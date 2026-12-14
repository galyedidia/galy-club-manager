import { findOptimalMatch, getPlayerRank, getPlayerRelationship } from './matchmaking.js'

const toMillis = (ts) => {
  if (!ts) return 0
  if (typeof ts === 'number') return ts
  if (ts.toDate) return ts.toDate().getTime()
  if (ts.seconds !== undefined) return ts.seconds * 1000
  if (ts instanceof Date) return ts.getTime()
  return 0
}

const samePair = (t1 = [], t2 = []) => {
  if (t1.length !== 2 || t2.length !== 2) return false
  return (t1[0] === t2[0] && t1[1] === t2[1]) || (t1[0] === t2[1] && t1[1] === t2[0])
}

/**
 * Checks if a wish-list game has already been played in doneGames
 * (only counting games finished at/after the wish was created, so rematches work).
 */
export const hasWishGameBeenPlayed = (wishGame, doneGames = []) => {
  if (!wishGame || !doneGames || doneGames.length === 0) return false
  const aTeam = wishGame.aTeam || []
  const bTeam = wishGame.bTeam || []
  if (aTeam.length !== 2 || bTeam.length !== 2) return false

  const createdMs = toMillis(wishGame.createdAt)

  return doneGames.some((dg) => {
    const endMs = toMillis(dg.endTime)
    if (createdMs > 0 && endMs > 0 && endMs < createdMs) {
      return false
    }
    const winTeam = dg.winTeam || []
    const loseTeam = dg.loseTeam || []
    return (
      (samePair(aTeam, winTeam) && samePair(bTeam, loseTeam)) ||
      (samePair(aTeam, loseTeam) && samePair(bTeam, winTeam))
    )
  })
}

/**
 * Returns live status of a player during an active session.
 */
export const getPlayerLiveStatus = (playerId, allClubPlayersDocs = [], courts = []) => {
  const player = allClubPlayersDocs.find((p) => p.id === playerId)
  if (!player || !player.inSession) {
    return { state: 'left', courtId: null, courtNumber: null, isWaitingCourt: false }
  }

  for (const c of courts || []) {
    const inCourt = (c.aTeam || []).includes(playerId) || (c.bTeam || []).includes(playerId)
    if (inCourt) {
      if (c.waitingCourt) {
        return {
          state: 'waitingCourt',
          courtId: c.id,
          courtNumber: (c.waitingIndex || 0) + 1,
          isWaitingCourt: true
        }
      }
      return {
        state: c.gameOn ? 'playing' : 'staged',
        courtId: c.id,
        courtNumber: c.id + 1,
        isWaitingCourt: false
      }
    }
  }

  return { state: 'ready', courtId: null, courtNumber: null, isWaitingCourt: false }
}

/**
 * Evaluates a wish-list game's readiness, completion status, team balance, and constraint conflicts.
 */
export const evaluateWishGame = (wishGame, allClubPlayersDocs = [], courts = [], doneGames = []) => {
  const aTeam = wishGame.aTeam || []
  const bTeam = wishGame.bTeam || []
  const allIds = [...aTeam, ...bTeam]

  const isPlayed = hasWishGameBeenPlayed(wishGame, doneGames)
  const isSent = wishGame.status === 'sent'
  const isCompleted = isPlayed || isSent
  const isFull = aTeam.length === 2 && bTeam.length === 2

  const playerStatuses = {}
  allIds.forEach((id) => {
    playerStatuses[id] = getPlayerLiveStatus(id, allClubPlayersDocs, courts)
  })

  const hasLeftPlayer = allIds.some((id) => playerStatuses[id].state === 'left')
  const isReady =
    !isCompleted &&
    isFull &&
    allIds.every((id) => playerStatuses[id].state === 'ready')

  // Check relationship conflicts (FORBIDDEN / AVOID)
  const conflicts = []
  for (let i = 0; i < allIds.length; i++) {
    for (let j = i + 1; j < allIds.length; j++) {
      const p1 = allIds[i]
      const p2 = allIds[j]
      const rel = getPlayerRelationship(p1, p2, allClubPlayersDocs)
      if (!rel.exists) continue

      const sameTeam =
        (aTeam.includes(p1) && aTeam.includes(p2)) ||
        (bTeam.includes(p1) && bTeam.includes(p2))

      if (rel.courtRule === 'FORBIDDEN' || rel.courtRule === 'AVOID') {
        conflicts.push({ p1, p2, level: rel.courtRule, scope: 'court', notes: rel.notes })
      } else if (sameTeam && (rel.partnerRule === 'FORBIDDEN' || rel.partnerRule === 'AVOID')) {
        conflicts.push({ p1, p2, level: rel.partnerRule, scope: 'partner', notes: rel.notes })
      }
    }
  }

  // Team balance diff for display
  const sumA = aTeam.reduce((acc, id) => acc + getPlayerRank(id, allClubPlayersDocs), 0)
  const sumB = bTeam.reduce((acc, id) => acc + getPlayerRank(id, allClubPlayersDocs), 0)

  return {
    isPlayed,
    isSent,
    isCompleted,
    isFull,
    isReady,
    hasLeftPlayer,
    playerStatuses,
    conflicts,
    sumA,
    sumB,
    balanceDiff: Math.abs(sumA - sumB)
  }
}

/**
 * Returns empty courts that can immediately receive a 4-player game.
 */
export const getEmptyTargetCourts = (courts = []) => {
  return (courts || []).filter(
    (c) => !c.gameOn && (c.aTeam || []).length === 0 && (c.bTeam || []).length === 0
  )
}

/**
 * Auto-fills remaining slots of a partial wish-list game using the existing smart matchmaker.
 * When preferWaiting is true, tries currently waiting players first; falls back to all session players.
 */
export const autoFillWishGame = ({
  aTeam = [],
  bTeam = [],
  allClubPlayersDocs = [],
  waitingPlayers = [],
  playersAtSession = [],
  doneGames = [],
  preferWaiting = false
}) => {
  const chosenIds = new Set([...aTeam, ...bTeam])
  const slotsNeeded = (2 - aTeam.length) + (2 - bTeam.length)
  if (slotsNeeded <= 0) {
    return { success: true, aTeam, bTeam }
  }

  const filterPool = (list) =>
    (list || []).filter((p) => !p.isCoach && !chosenIds.has(p.id))

  if (preferWaiting) {
    const waitingPool = filterPool(waitingPlayers)
    if (waitingPool.length >= slotsNeeded) {
      const res = findOptimalMatch({
        court: { aTeam, bTeam },
        waitingPlayers: waitingPool,
        allClubPlayersDocs,
        doneGames
      })
      if (res && res.success) {
        return { ...res, source: 'waiting' }
      }
    }
  }

  const sessionPool = filterPool(playersAtSession)
  if (sessionPool.length < slotsNeeded) {
    return { success: false, reason: 'NOT_ENOUGH_PLAYERS', aTeam, bTeam }
  }

  const res = findOptimalMatch({
    court: { aTeam, bTeam },
    waitingPlayers: sessionPool,
    allClubPlayersDocs,
    doneGames
  })
  return res && res.success
    ? { ...res, source: 'session' }
    : { success: false, reason: 'NO_VALID_MATCH', aTeam, bTeam }
}
