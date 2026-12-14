import { useState, useEffect } from "react"

import { useAuthContext } from "../../hooks/useAuthContext"
import { useCollection } from "../../hooks/useCollection"
import { useDocument } from "../../hooks/useDocument"
import { useFirestore } from "../../hooks/useFirestore"
import { timestamp } from "../../firebase/config"

import AllCourts from "./AllCourts"
import WaitingPlayers from "./WaitingPlayers"
import Coaches from "./Coaches"
import ExitSession from "./ExitSession"
import AddPlayersModal from "./AddPlayersModal"
import ScoreBoard from "./ScoreBoard"
import ScoreboardModal from "./ScoreboardModal"
import EndSessionErrorModal from "./EndSessionErrorModal"
import EndSessionConfirmModal from "./EndSessionConfirmModal"
import DoneGamesModal from "./DoneGamesModal"
import SessionReportModal from "./SessionReportModal"
import ConstraintWarningModal from "./ConstraintWarningModal"
import WishListModal from "./WishListModal"

import { calculateScoreBoard } from "./ScoreBoardUtil"
import { findOptimalMatch, sortWaitingPlayers, getPlayerRelationship } from "../../utils/matchmaking"
import { evaluateWishGame, autoFillWishGame } from "../../utils/wishList"

import addPlayersImg from '../../assets/add-players-pink.png'
import endSessionImg from '../../assets/end-session.png'
import mouseImg      from '../../assets/mouse.png'
import touchImg      from '../../assets/touch.png'

import { motion, AnimatePresence } from "framer-motion"
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { TouchBackend } from 'react-dnd-touch-backend';
import Log from "../../components/LogUtil"

export default function ActiveSession({ sessionId, isEn }) {
  
  /*
  Fields in the session stored in firebase
  - players - All players attending the active session - array of objects - each has player Id and if left the session
  - courts - array of courts, each game has
    - id - the court id 
    - aTeam - list of player IDs
    - bTeam - list of player IDs
    - startTime
    - gameOn - indicate if the game is running
    - waitingCourt - is it the waiting court

  - doneGames - array of games, each game has
    - winTeam - list of player IDs
    - loseTeam - list of player IDs
    - startTime & endTime
    - courtNumber

  Aiding lists
  - allClubPlayersDocs - snapshot from firbase that holds all club players with all thier data
  - playersAtSession - array of player Ids which attends the session
  - playersNotAtSession - array of player objects which do not attend the session

  - courts - state which holds the players and start time for each court

  */

  // States
  const [showAddPlayersModal, setShowAddPlayersModal] = useState(false)
  const [showScoreboardModal, setShowScoreboardModal] = useState(false)
  const [showSessionReportModal, setShowSessionReportModal] = useState(false)
  const [showWishListModal, setShowWishListModal] = useState(false)
  const [showDoneGamesModal, setShowDoneGamesModal] = useState(null)
  const [endSessionModal, setEndSessionModal] = useState('NONE')
  const [constraintWarning, setConstraintWarning] = useState(null)
  const [touch, setTouch] = useState(!!localStorage.getItem('touch'))
  const [time, setTime] = useState(0)

  // Master Clock: Single 1-second interval for all courts and waiting players
  useEffect(() => {
    const intervalId = setInterval(() => {
      setTime((prevTime) => prevTime + 1)
    }, 1000)
    return () => clearInterval(intervalId)
  }, [])

  // Get Active Session
  const {document: activeSessionDoc} = useDocument('sessions',sessionId)
  Log ('activeSession',"activeSessionDoc",activeSessionDoc)

  // Hook for firestore to update Active Session
  const {updateDocument: updateSessionDocument } = useFirestore('sessions')
 
  // Hook for firestore to update Players
  const {updateDocument: updatePlayerDocument } = useFirestore('players')

  // Get All Club Players
  const { user } = useAuthContext()
  const { documents: allClubPlayersDocs } = useCollection (
    'players',
    ["clubId","==",user.clubId],
    null,
    null//["firstName","desc"]
  )
  
  // Get Hide Scoreboard indication
  const { document: clubDoc } = useDocument('clubs',user.clubId)
  const hideScoreboard = clubDoc ? clubDoc.hideScoreboard : false

  // Players at the session and players not in session
  const playersAtSession    = allClubPlayersDocs ? allClubPlayersDocs.filter((p)=> p.inSession) : []
  const playersNotAtSession = allClubPlayersDocs ? allClubPlayersDocs.filter((p)=>!p.inSession) : []
  Log ('activeSession',"allClubPlayersDocs" ,allClubPlayersDocs)
  Log ('activeSession',"playersAtSession"   ,playersAtSession)
  Log ('activeSession',"playersNotAtSession",playersNotAtSession)

  // Waiting players - players (not coaches) which are in the session but not in courts
  // construct aiding list of players in Court, then filter out
  const _playersInCourts = activeSessionDoc ? activeSessionDoc.courts.flatMap((c) => [...c.aTeam,...c.bTeam]) : []
  Log ('activeSession',"_playersInCourt",_playersInCourts)
  const unSortedWaiting = allClubPlayersDocs ? playersAtSession.filter((player)=>!_playersInCourts.includes(player.id) && !player.isCoach) : []
  const waitingPlayers = sortWaitingPlayers(unSortedWaiting)
  Log ('activeSession',"waitingPlayers",waitingPlayers)

  //Number of waiting courts is dynamic
  const numWaitingCourts = activeSessionDoc ? activeSessionDoc.courts.filter((c)=>c.waitingCourt).length : 0

  // Coaches at session are players at session that are coach. Update if Coach is in Court
  const coachesAtSession = allClubPlayersDocs
    ? playersAtSession.filter((p) => p.isCoach).map((c) => ({ ...c, coachInCourt: _playersInCourts.includes(c.id) }))
    : []

  // Scoreboard  
  const scoreBoard = activeSessionDoc ? calculateScoreBoard(activeSessionDoc) : null

  // Wish List live badge summary (how many active & how many ready right now)
  const wishListGames = activeSessionDoc?.wishListGames || []
  const wishListEvaluations = (activeSessionDoc && allClubPlayersDocs)
    ? wishListGames.map((w) => evaluateWishGame(w, allClubPlayersDocs, activeSessionDoc.courts, activeSessionDoc.doneGames || []))
    : []
  const activeWishCount = wishListEvaluations.filter((e) => !e.isCompleted).length
  const readyWishCount = wishListEvaluations.filter((e) => e.isReady).length

  // Log session matchmaking stats to console
  useEffect(() => {
    if (activeSessionDoc && activeSessionDoc.doneGames && allClubPlayersDocs) {
      const stats = {}
      activeSessionDoc.doneGames.forEach((game) => {
        const checkTeam = (team) => {
          if (!team || team.length < 2) return
          const [p1Id, p2Id] = team
          const p1 = allClubPlayersDocs.find(x => x.id === p1Id)
          const p2 = allClubPlayersDocs.find(x => x.id === p2Id)
          const r1 = Number(p1?.rank) || 3
          const r2 = Number(p2?.rank) || 3
          const diff1 = r2 - r1
          const diff2 = r1 - r2

          const record = (pId, name, rank, diff) => {
            if (!stats[pId]) stats[pId] = { 'שם': name, 'רמה': rank, 'סה"כ': 0, '🟢 מאוזן': 0, '🟣 אתגר': 0, '🟠 חיזוק': 0 }
            stats[pId]['סה"כ']++
            if (diff >= 2) stats[pId]['🟣 אתגר']++
            else if (diff <= -2) stats[pId]['🟠 חיזוק']++
            else stats[pId]['🟢 מאוזן']++
          }
          record(p1Id, `${p1?.firstName || ''} ${p1?.familyName || ''}`.trim(), r1, diff1)
          record(p2Id, `${p2?.firstName || ''} ${p2?.familyName || ''}`.trim(), r2, diff2)
        }
        checkTeam(game.winTeam)
        checkTeam(game.loseTeam)
      })
      console.log('📊 [דוח סיכום משחקי אימון]:')
      console.table(Object.values(stats))
    }
  }, [activeSessionDoc?.doneGames?.length, allClubPlayersDocs])

  // A helper function to return courts array with a player removed from all courts
  const getCourtsWithoutPlayer = (courts, playerId) => {
    return courts.map((c) => ({
      ...c,
      aTeam: c.aTeam.filter((p) => p !== playerId),
      bTeam: c.bTeam.filter((p) => p !== playerId)
    }))
  }
  
  // Update players DB that it is in the session
  const handleAddPlayer = async (playerId) => {
    await updatePlayerDocument(playerId,{inSession: true,gamesInSession: 0, endedLastGame:timestamp.fromDate(new Date())})
  }

  // 1. Remove player from Any Court it might be present
  // 2. Update players DB that it is in not in the session
  // 3. Update courts DB
  const handlePlayerLeftSession = async (playerId) => {
    // 1. 
    const updatedCourts = getCourtsWithoutPlayer(activeSessionDoc.courts, playerId)

    // 2.
    await updatePlayerDocument(playerId,{inSession: false,coachInCourt: false})

    // 3.
    await updateSessionDocument(activeSessionDoc.id,{courts: updatedCourts})
  }

  // Execute the actual court update after validations/confirmations
  const executeAddPlayerToCourt = async (playerId, court, aTeamSide) => {
    Log ('activeSession',"executeAddPlayerToCourt",activeSessionDoc)
    // 1. 
    const cleanedCourts = getCourtsWithoutPlayer(activeSessionDoc.courts, playerId)

    // 2. 
    const updatedCourts = cleanedCourts.map((c) => {
      if (c.id === court.id) {
        return {
          ...c,
          aTeam: aTeamSide ? [...c.aTeam, playerId] : c.aTeam,
          bTeam: !aTeamSide ? [...c.bTeam, playerId] : c.bTeam
        }
      }
      return c
    })

    // 3.
    await updateSessionDocument(activeSessionDoc.id,{courts: updatedCourts})
  }

  // This function is triggered by the HalfCourt when a player is dropped (added)
  const addPlayerToCourt = async (playerId, court, aTeamSide) => {
    Log ('activeSession',"addPlayerToCourt",activeSessionDoc)
    if (!court || !allClubPlayersDocs) return

    const targetTeam = (aTeamSide ? court.aTeam : court.bTeam).filter((id) => id !== playerId)
    const opponentTeam = (!aTeamSide ? court.aTeam : court.bTeam).filter((id) => id !== playerId)

    // 1. Check partner/teammate conflicts on the same side
    for (const tmId of targetTeam) {
      const rel = getPlayerRelationship(playerId, tmId, allClubPlayersDocs)
      if (rel.courtRule === 'FORBIDDEN' || rel.partnerRule === 'FORBIDDEN') {
        const p1 = allClubPlayersDocs.find((x) => x.id === playerId)
        const p2 = allClubPlayersDocs.find((x) => x.id === tmId)
        setConstraintWarning({
          playerId,
          court,
          aTeamSide,
          droppedPlayerName: `${p1?.firstName || ''} ${p1?.familyName || ''}`.trim(),
          conflictingPlayerName: `${p2?.firstName || ''} ${p2?.familyName || ''}`.trim(),
          reason: rel.courtRule === 'FORBIDDEN' ? 'FORBIDDEN_COURT' : 'FORBIDDEN_PARTNER',
          notes: rel.notes
        })
        return // Halt and ask coach for confirmation
      }
    }

    // 2. Check opponent conflicts on the other side (court-level forbidden)
    for (const opId of opponentTeam) {
      const rel = getPlayerRelationship(playerId, opId, allClubPlayersDocs)
      if (rel.courtRule === 'FORBIDDEN') {
        const p1 = allClubPlayersDocs.find((x) => x.id === playerId)
        const p2 = allClubPlayersDocs.find((x) => x.id === opId)
        setConstraintWarning({
          playerId,
          court,
          aTeamSide,
          droppedPlayerName: `${p1?.firstName || ''} ${p1?.familyName || ''}`.trim(),
          conflictingPlayerName: `${p2?.firstName || ''} ${p2?.familyName || ''}`.trim(),
          reason: 'FORBIDDEN_COURT',
          notes: rel.notes
        })
        return // Halt and ask coach for confirmation
      }
    }

    // No hard conflict, execute placement directly
    await executeAddPlayerToCourt(playerId, court, aTeamSide)
  }

  // 1. move the teams from the right waiting court to the relevant court
  // 2. empty the relevant waiting court
  // 3. If waitingIndex=0 and there is a waitingIndex=1 and there is any player there - move it to index=0 
  // 4. update DB
  const addWaitingCourtPlayersToCourt = async (court,waitingCourtId) => {
    const waitingCourt = activeSessionDoc.courts.find((c) => c.id === waitingCourtId)
    if (!waitingCourt) return

    const waitingATeam = [...waitingCourt.aTeam]
    const waitingBTeam = [...waitingCourt.bTeam]
    const nextWaitingCourt = (waitingCourt.waitingIndex === 0 && numWaitingCourts > 1)
      ? activeSessionDoc.courts.find((c) => c.id === waitingCourtId + 1)
      : null

    const updatedCourts = activeSessionDoc.courts.map((c) => {
      if (c.id === court.id) {
        return {
          ...c,
          aTeam: waitingATeam,
          bTeam: waitingBTeam
        }
      }
      if (c.id === waitingCourtId) {
        if (nextWaitingCourt) {
          return {
            ...c,
            aTeam: [...nextWaitingCourt.aTeam],
            bTeam: [...nextWaitingCourt.bTeam]
          }
        }
        return {
          ...c,
          aTeam: [],
          bTeam: []
        }
      }
      if (nextWaitingCourt && c.id === nextWaitingCourt.id) {
        return {
          ...c,
          aTeam: [],
          bTeam: []
        }
      }
      return c
    })

    // 4.
    await updateSessionDocument(activeSessionDoc.id,{courts: updatedCourts})
  }

  // 1. Update the court state
  // 2. update DB
  const startGame = async (courtId) => {
    const startTime = timestamp.fromDate(new Date())
    const updatedCourts = activeSessionDoc.courts.map((c) => {
      if (c.id === courtId) {
        return {
          ...c,
          gameOn: true,
          startTime
        }
      }
      return c
    })

    // 2.
    await updateSessionDocument(activeSessionDoc.id,{courts: updatedCourts})
  }

  // 1. Create done game 
  // 2. Remove the players from the court
  // 3. Update the Session DB with new done game, and court being freed
  // 4. Update each player with the number of sessions + end time of the game
  const endGame = async (winTeam,courtId) => {
    Log ('activeSession',"endGame winTeam",winTeam)
    Log ('activeSession',"endGame courtId",courtId)
    console.log('endGame court:',courtId," win Team: ",winTeam)
    const targetCourt = activeSessionDoc.courts.find((c) => c.id === courtId)
    if (!targetCourt) return

    const _allPlayers = [...targetCourt.aTeam, ...targetCourt.bTeam]
    const endedLastGame = timestamp.fromDate(new Date())

    // 1. Update player stats first so they have fresh timestamps before leaving the court
    await Promise.all(_allPlayers.map(async (playerId)=> {
      let playerDoc = allClubPlayersDocs ? allClubPlayersDocs.find((player)=>player.id===playerId) : null
      let preGamesInSession = playerDoc ? playerDoc.gamesInSession : 0
      if (preGamesInSession === null || preGamesInSession === undefined) {
        preGamesInSession = 0
      }
      return updatePlayerDocument(playerId,{gamesInSession: preGamesInSession+1, endedLastGame})
    }))

    // 2. Prepare done game
    const doneGame = {
      courtNumber: courtId,
      winTeam:  winTeam ==='aWin' ? [...targetCourt.aTeam] : [...targetCourt.bTeam],
      loseTeam: winTeam ==='aWin' ? [...targetCourt.bTeam] : [...targetCourt.aTeam],
      startTime: targetCourt.startTime,
      endTime: endedLastGame
    }

    // 3. Clear the court
    const updatedCourts = activeSessionDoc.courts.map((c) => {
      if (c.id === courtId) {
        return {
          ...c,
          aTeam: [],
          bTeam: [],
          gameOn: false,
          startTime: ''
        }
      }
      return c
    })

    // 4. Update session document
    const updatedDoneGames = [...(activeSessionDoc.doneGames || []), doneGame]
    await updateSessionDocument(activeSessionDoc.id,{
      doneGames: updatedDoneGames,
      courts: updatedCourts
    })
  }
  
  // This is triggered when a player is dragged to the waiting queue
  // to handle this, it is only needed to remove it from the court
  const handleDropBackToWaiting = async (playerId) => {
    const updatedCourts = getCourtsWithoutPlayer(activeSessionDoc.courts, playerId)
    await updateSessionDocument(activeSessionDoc.id,{courts: updatedCourts})
  }

  const confirmEndSession = () => {
    if (activeSessionDoc.courts.some((c)=>c.gameOn)) {
      setEndSessionModal('END_SESSION_ERROR')
    } else {
      setEndSessionModal('END_SESSION_CONFIRM')  
    }
  }
  
  const endSession = async () => {
    await Promise.all(playersAtSession.map((player) =>
      updatePlayerDocument(player.id,{inSession: false, coachInCourt: false})
    ))
    const coaches = coachesAtSession.map((c) => (c.id) )
    await updateSessionDocument(activeSessionDoc.id,{isActive: false,coaches})
  }

  const showScoreboard = () => {
    setShowScoreboardModal(true)
  }
  const doneShowScoreboard = () => {
    setShowScoreboardModal(false)
  }
  // This function toggeles the backend of the DND
  // The page has to reload, so it is saved in the active session
  const switchMouseTouch = async () => {
    if (touch) {
      localStorage.removeItem('touch')
      setTouch(false)
    } else {
      localStorage.setItem('touch','touch')
      setTouch(true)
    }
    window.location.reload()
  }

  // Add Waiting Court
  const addWaitingCourt = async () => {
    const lastWaitingCourt = activeSessionDoc.courts[activeSessionDoc.courts.length-1]
    const newCourt = {
      id: activeSessionDoc.courts.length,
      aTeam:[],
      bTeam:[],
      gameOn: false,
      startedAt:'',
      waitingCourt: true,
      waitingIndex: (lastWaitingCourt ? lastWaitingCourt.waitingIndex : 0) + 1
    }
    const updatedCourts = [...activeSessionDoc.courts, newCourt]
    await updateSessionDocument(activeSessionDoc.id,{courts: updatedCourts})
  }

  const removeWaitingCourt = async () => {
    const updatedCourts = activeSessionDoc.courts.slice(0, -1)
    await updateSessionDocument(activeSessionDoc.id,{courts: updatedCourts})
  }

  const autoMatchCourt = async (courtId) => {
    const targetCourt = activeSessionDoc.courts.find((c) => c.id === courtId)
    if (!targetCourt) return

    const result = findOptimalMatch({
      court: targetCourt,
      waitingPlayers,
      allClubPlayersDocs,
      doneGames: activeSessionDoc.doneGames || []
    })

    if (result && result.success) {
      const updatedCourts = activeSessionDoc.courts.map((c) => {
        if (c.id === courtId) {
          return {
            ...c,
            aTeam: result.aTeam,
            bTeam: result.bTeam
          }
        }
        return c
      })
      await updateSessionDocument(activeSessionDoc.id, { courts: updatedCourts })
    }
  }

  const handlePlayerClick = (playerId) => {
    setShowDoneGamesModal(playerId)
  }

  // Wish List handlers
  const handleSaveWishGame = async (wishGame) => {
    const existing = activeSessionDoc.wishListGames || []
    const exists = existing.some((w) => w.id === wishGame.id)
    const updated = exists
      ? existing.map((w) => (w.id === wishGame.id ? wishGame : w))
      : [...existing, wishGame]
    await updateSessionDocument(activeSessionDoc.id, { wishListGames: updated })
  }

  const handleDeleteWishGame = async (wishId) => {
    const existing = activeSessionDoc.wishListGames || []
    const updated = existing.filter((w) => w.id !== wishId)
    await updateSessionDocument(activeSessionDoc.id, { wishListGames: updated })
  }

  const handleRestoreWishGame = async (wishId) => {
    const existing = activeSessionDoc.wishListGames || []
    const updated = existing.map((w) =>
      w.id === wishId ? { ...w, status: 'pending', createdAt: Date.now() } : w
    )
    await updateSessionDocument(activeSessionDoc.id, { wishListGames: updated })
  }

  const handleAutoFillSavedWish = async (wishGame) => {
    const res = autoFillWishGame({
      aTeam: wishGame.aTeam || [],
      bTeam: wishGame.bTeam || [],
      allClubPlayersDocs,
      waitingPlayers,
      playersAtSession,
      doneGames: activeSessionDoc.doneGames || [],
      preferWaiting: true
    })
    if (!res.success) return false

    const existing = activeSessionDoc.wishListGames || []
    const updated = existing.map((w) =>
      w.id === wishGame.id ? { ...w, aTeam: res.aTeam, bTeam: res.bTeam } : w
    )
    await updateSessionDocument(activeSessionDoc.id, { wishListGames: updated })
    return true
  }

  const handleLaunchWishGame = async (wishGame, targetCourtId) => {
    const targetCourt = activeSessionDoc.courts.find((c) => c.id === targetCourtId)
    if (!targetCourt || targetCourt.gameOn || targetCourt.aTeam.length > 0 || targetCourt.bTeam.length > 0) {
      return
    }

    const allWishPlayers = [...(wishGame.aTeam || []), ...(wishGame.bTeam || [])]
    let cleanedCourts = activeSessionDoc.courts
    allWishPlayers.forEach((pid) => {
      cleanedCourts = getCourtsWithoutPlayer(cleanedCourts, pid)
    })

    const updatedCourts = cleanedCourts.map((c) => {
      if (c.id === targetCourtId) {
        return {
          ...c,
          aTeam: [...(wishGame.aTeam || [])],
          bTeam: [...(wishGame.bTeam || [])]
        }
      }
      return c
    })

    const updatedWishList = (activeSessionDoc.wishListGames || []).map((w) =>
      w.id === wishGame.id ? { ...w, status: 'sent' } : w
    )

    await updateSessionDocument(activeSessionDoc.id, {
      courts: updatedCourts,
      wishListGames: updatedWishList
    })
    setShowWishListModal(false)
  }
  return (
    <>
      {activeSessionDoc && <DndProvider backend={!touch ? HTML5Backend : TouchBackend}> 
        <motion.div className="active-session-container">
          <AnimatePresence>
            {showAddPlayersModal && 
              <AddPlayersModal  handleAddPlayer={handleAddPlayer} 
                                playersNotAtSession={playersNotAtSession}
                                done={()=> setShowAddPlayersModal(false)} isEn={isEn}/>}
            {showScoreboardModal && 
              <ScoreboardModal allClubPlayersDocs={allClubPlayersDocs} done={doneShowScoreboard} scoreboard={scoreBoard} maxShow={10} isEn={isEn}/>
            }
            {endSessionModal === 'END_SESSION_ERROR' && <EndSessionErrorModal done={() => setEndSessionModal('NONE')} isEn={isEn}/>}
            {endSessionModal === 'END_SESSION_CONFIRM' && <EndSessionConfirmModal cancel={() => setEndSessionModal('NONE')} ok={endSession} isEn={isEn}/>}
            {showSessionReportModal && <SessionReportModal allClubPlayersDocs={allClubPlayersDocs} done={()=>setShowSessionReportModal(false)} isEn={isEn} 
                                                           session={activeSessionDoc} onPlayerClick={handlePlayerClick}/>}
            {showWishListModal && (
              <WishListModal
                session={activeSessionDoc}
                allClubPlayersDocs={allClubPlayersDocs}
                playersAtSession={playersAtSession}
                waitingPlayers={waitingPlayers}
                isEn={isEn}
                done={() => setShowWishListModal(false)}
                onSaveWishGame={handleSaveWishGame}
                onDeleteWishGame={handleDeleteWishGame}
                onRestoreWishGame={handleRestoreWishGame}
                onLaunchWishGame={handleLaunchWishGame}
                onAutoFillSavedWish={handleAutoFillSavedWish}
              />
            )}
            {showDoneGamesModal && <DoneGamesModal allClubPlayersDocs={allClubPlayersDocs} done={()=>setShowDoneGamesModal(null)} isEn={isEn} 
                                                   playerId={showDoneGamesModal} session={activeSessionDoc}/>}
            {constraintWarning && (
              <ConstraintWarningModal
                warning={constraintWarning}
                onConfirm={async () => {
                  const { playerId, court, aTeamSide } = constraintWarning
                  setConstraintWarning(null)
                  await executeAddPlayerToCourt(playerId, court, aTeamSide)
                }}
                onCancel={() => setConstraintWarning(null)}
                isEn={isEn}
              />
            )}
          </AnimatePresence>
          <div className="all-courts">
            {allClubPlayersDocs && <AllCourts allClubPlayersDocs={allClubPlayersDocs} courts={activeSessionDoc.courts} startGame={startGame} 
                endGame={endGame}
                addPlayerToCourt={addPlayerToCourt}
                addWaitingCourtPlayersToCourt={addWaitingCourtPlayersToCourt}
                isEn={isEn} viewer={!user.isCoach} addWaitingCourt={addWaitingCourt} numWaitingCourts={numWaitingCourts}
                removeWaitingCourt={removeWaitingCourt} handlePlayerClick={handlePlayerClick} time={time}
                autoMatchCourt={autoMatchCourt}/>}
            <div className="side-bar-container">
              <Coaches coachesAtSession={coachesAtSession} handleDropBackToWaiting={handleDropBackToWaiting} isEn={isEn} viewer={!user.isCoach} handlePlayerClick={handlePlayerClick}/>
              {user.isCoach && <button className="add-players-btn" onClick={()=>setShowAddPlayersModal(true)}>
                <img src={addPlayersImg} alt="add-players"/>
              </button>}
              {user.isCoach && (
                <div className="sidebar-action-row">
                  <button className="session-report-btn" onClick={()=>setShowSessionReportModal(true)} title={isEn ? "Session Matchmaking Report" : "דוח סוגי משחקים"}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="session-report-icon">
                      <line x1="18" y1="20" x2="18" y2="10" />
                      <line x1="12" y1="20" x2="12" y2="4" />
                      <line x1="6" y1="20" x2="6" y2="14" />
                      <line x1="2" y1="20" x2="22" y2="20" />
                    </svg>
                  </button>
                  <button
                    className={`wishlist-btn ${readyWishCount > 0 ? 'wishlist-btn-has-ready' : ''}`}
                    onClick={() => setShowWishListModal(true)}
                    title={
                      readyWishCount > 0
                        ? (isEn ? `Planned Games (${readyWishCount} ready now!)` : `רשימת משחקים (${readyWishCount} מוכנים עכשיו!)`)
                        : (isEn ? "Planned Games Wish List" : "רשימת משחקים מתוכננים")
                    }
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="wishlist-icon">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                    {(readyWishCount > 0 || activeWishCount > 0) && (
                      <span className={`wishlist-badge ${readyWishCount > 0 ? 'wishlist-badge-ready' : 'wishlist-badge-pending'}`}>
                        {readyWishCount > 0 ? readyWishCount : activeWishCount}
                      </span>
                    )}
                  </button>
                </div>
              )}
              {!hideScoreboard && <ScoreBoard allClubPlayersDocs={allClubPlayersDocs} scoreBoard={scoreBoard} maxShow={user.isCoach?3:10} clickOnScoreboard={showScoreboard} isEn={isEn} />}
              {hideScoreboard && <div><p className="no-scores-yet"> </p></div>}
              {user.isCoach && <ExitSession handleExitSession={handlePlayerLeftSession} isEn={isEn}/>}
              {user.isCoach && <button className="mouse-touch-btn" onClick={switchMouseTouch} >
                <img src={!touch?mouseImg:touchImg} alt="end session"/>
              </button>}
              {user.isCoach && <button className="end-session-btn" onClick={confirmEndSession} >
                <img src={endSessionImg} alt="end session"/>
              </button>}
            </div>
          </div>
          <WaitingPlayers 
            waitingPlayers={waitingPlayers} 
            handleDropBackToWaiting={handleDropBackToWaiting}
            isEn={isEn} viewer={!user.isCoach} handlePlayerClick={handlePlayerClick}
            time={time}
            />
        </motion.div>
      </DndProvider>}
    </>
  )
}
