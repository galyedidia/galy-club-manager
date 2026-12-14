import { useState, useMemo } from 'react'
import { motion } from 'framer-motion'
import birdie from '../../assets/birdie.jpg'
import {
  autoFillWishGame,
  evaluateWishGame,
  getEmptyTargetCourts,
  getPlayerLiveStatus
} from '../../utils/wishList'

export default function WishListModal({
  session,
  allClubPlayersDocs = [],
  playersAtSession = [],
  waitingPlayers = [],
  isEn,
  done,
  onSaveWishGame,
  onDeleteWishGame,
  onRestoreWishGame,
  onLaunchWishGame,
  onAutoFillSavedWish
}) {
  const backdropVar = {
    hidden: { opacity: 0, transition: { duration: 0.15 } },
    visible: { opacity: 1 },
    exit: { opacity: 0, transition: { duration: 0.15 } }
  }
  const modalVar = {
    hidden: { opacity: 0, scale: 0.85 },
    visible: { opacity: 1, scale: 1, transition: { duration: 0.3, type: 'spring' } },
    exit: { opacity: 0, scale: 0.85, transition: { duration: 0.15 } }
  }

  const courts = session?.courts || []
  const doneGames = session?.doneGames || []
  const wishListGames = session?.wishListGames || []

  // UI view state: 'list' or 'builder'
  const [view, setView] = useState('list')
  const [editingId, setEditingId] = useState(null)
  const [aTeam, setATeam] = useState([])
  const [bTeam, setBTeam] = useState([])
  const [activeSide, setActiveSide] = useState('a')
  const [searchText, setSearchText] = useState('')
  const [notice, setNotice] = useState('')

  const getPlayer = (id) => allClubPlayersDocs.find((p) => p.id === id)
  const getPhoto = (player) => (player && player.photoURL ? player.photoURL : birdie)
  const getShortName = (player) => {
    if (!player) return '?'
    return player.nickName || player.firstName || '?'
  }
  const getFullName = (player) => {
    if (!player) return '?'
    return `${player.firstName || ''} ${player.familyName || ''}`.trim()
  }

  const emptyCourts = useMemo(() => getEmptyTargetCourts(courts), [courts])

  // Evaluate every wish game with live status
  const evaluatedWishes = useMemo(() => {
    return wishListGames.map((w) => ({
      game: w,
      evalData: evaluateWishGame(w, allClubPlayersDocs, courts, doneGames)
    }))
  }, [wishListGames, allClubPlayersDocs, courts, doneGames])

  // Active wishes sorted: Ready first, then partial/waiting by creation order
  const activeWishes = useMemo(() => {
    return evaluatedWishes
      .filter((item) => !item.evalData.isCompleted)
      .sort((a, b) => {
        if (a.evalData.isReady !== b.evalData.isReady) {
          return a.evalData.isReady ? -1 : 1
        }
        return (a.game.createdAt || 0) - (b.game.createdAt || 0)
      })
  }, [evaluatedWishes])

  // Completed (played or sent) wishes stay grayed out at the bottom
  const completedWishes = useMemo(() => {
    return evaluatedWishes
      .filter((item) => item.evalData.isCompleted)
      .sort((a, b) => (b.game.createdAt || 0) - (a.game.createdAt || 0))
  }, [evaluatedWishes])

  // Count how many active wish games each player is already in
  const activeWishCountByPlayer = useMemo(() => {
    const map = {}
    activeWishes.forEach(({ game }) => {
      if (editingId && game.id === editingId) return
      ;[...(game.aTeam || []), ...(game.bTeam || [])].forEach((id) => {
        map[id] = (map[id] || 0) + 1
      })
    })
    return map
  }, [activeWishes, editingId])

  // Evaluate the current builder draft for live conflict/balance preview
  const builderEval = useMemo(() => {
    return evaluateWishGame({ aTeam, bTeam, status: 'pending' }, allClubPlayersDocs, courts, doneGames)
  }, [aTeam, bTeam, allClubPlayersDocs, courts, doneGames])

  const openNewBuilder = () => {
    setEditingId(null)
    setATeam([])
    setBTeam([])
    setActiveSide('a')
    setSearchText('')
    setNotice('')
    setView('builder')
  }

  const openEditBuilder = (wishGame) => {
    setEditingId(wishGame.id)
    setATeam([...(wishGame.aTeam || [])])
    setBTeam([...(wishGame.bTeam || [])])
    setActiveSide((wishGame.aTeam || []).length < 2 ? 'a' : 'b')
    setSearchText('')
    setNotice('')
    setView('builder')
  }

  const handleTogglePlayer = (playerId) => {
    setNotice('')
    if (aTeam.includes(playerId)) {
      setATeam((prev) => prev.filter((id) => id !== playerId))
      setActiveSide('a')
      return
    }
    if (bTeam.includes(playerId)) {
      setBTeam((prev) => prev.filter((id) => id !== playerId))
      setActiveSide('b')
      return
    }

    if (activeSide === 'a' && aTeam.length < 2) {
      const nextA = [...aTeam, playerId]
      setATeam(nextA)
      if (nextA.length === 2 && bTeam.length < 2) setActiveSide('b')
    } else if (activeSide === 'b' && bTeam.length < 2) {
      const nextB = [...bTeam, playerId]
      setBTeam(nextB)
      if (nextB.length === 2 && aTeam.length < 2) setActiveSide('a')
    } else if (aTeam.length < 2) {
      setATeam((prev) => [...prev, playerId])
    } else if (bTeam.length < 2) {
      setBTeam((prev) => [...prev, playerId])
    }
  }

  const handleBuilderAutoFill = () => {
    setNotice('')
    const res = autoFillWishGame({
      aTeam,
      bTeam,
      allClubPlayersDocs,
      waitingPlayers,
      playersAtSession,
      doneGames,
      preferWaiting: false
    })
    if (res.success) {
      setATeam(res.aTeam)
      setBTeam(res.bTeam)
    } else {
      setNotice(
        isEn
          ? 'Not enough eligible session players to auto-fill remaining slots.'
          : 'אין מספיק שחקנים זמינים באימון להשלמה אוטומטית.'
      )
    }
  }

  const handleSave = async () => {
    if (aTeam.length + bTeam.length === 0) return
    await onSaveWishGame({
      id: editingId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      aTeam,
      bTeam,
      status: 'pending',
      createdAt: Date.now()
    })
    setView('list')
    setEditingId(null)
    setNotice('')
  }

  const handleCardAutoFill = async (wishGame) => {
    setNotice('')
    const ok = await onAutoFillSavedWish(wishGame)
    if (!ok) {
      setNotice(
        isEn
          ? 'Not enough eligible players in session to auto-fill this game.'
          : 'אין מספיק שחקנים זמינים באימון להשלמת משחק זה.'
      )
    }
  }

  // Format player status pill text
  const renderStatusPill = (statusObj) => {
    if (!statusObj) return null
    if (statusObj.state === 'ready') {
      return (
        <span className="wl-status-pill wl-pill-ready">
          🟢 {isEn ? 'Waiting' : 'ממתין'}
        </span>
      )
    }
    if (statusObj.state === 'playing') {
      return (
        <span className="wl-status-pill wl-pill-playing">
          🎾 {isEn ? `Crt ${statusObj.courtNumber}` : `מגרש ${statusObj.courtNumber}`}
        </span>
      )
    }
    if (statusObj.state === 'staged') {
      return (
        <span className="wl-status-pill wl-pill-staged">
          ⏳ {isEn ? `Crt ${statusObj.courtNumber}` : `מגרש ${statusObj.courtNumber}`}
        </span>
      )
    }
    if (statusObj.state === 'waitingCourt') {
      return (
        <span className="wl-status-pill wl-pill-staged">
          ⏳ {isEn ? `Next ${statusObj.courtNumber}` : `הבא ${statusObj.courtNumber}`}
        </span>
      )
    }
    return (
      <span className="wl-status-pill wl-pill-left">
        🚪 {isEn ? 'Left Session' : 'עזב את האימון'}
      </span>
    )
  }

  const getCourtButtonLabel = (court) => {
    if (court.waitingCourt) {
      const idx = court.waitingIndex || 0
      if (idx === 0) return isEn ? 'Next' : 'הבא'
      if (idx === 1) return isEn ? 'Next Next' : 'הבא הבא'
      return isEn ? `Next ${idx + 1}` : `הבא ${idx + 1}`
    }
    return `${court.id + 1}`
  }

  // Sorted players for builder picker: waiting non-coaches first, then playing non-coaches, then coaches
  const pickerPlayers = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    const filtered = playersAtSession.filter((p) => {
      if (!q) return true
      const full = `${p.firstName || ''} ${p.familyName || ''} ${p.nickName || ''}`.toLowerCase()
      return full.includes(q)
    })

    return filtered
      .map((p) => ({
        player: p,
        status: getPlayerLiveStatus(p.id, allClubPlayersDocs, courts)
      }))
      .sort((a, b) => {
        if (!!a.player.isCoach !== !!b.player.isCoach) return a.player.isCoach ? 1 : -1
        const order = { ready: 0, staged: 1, waitingCourt: 2, playing: 3, left: 4 }
        const diff = (order[a.status.state] ?? 5) - (order[b.status.state] ?? 5)
        if (diff !== 0) return diff
        return (a.player.firstName || '').localeCompare(b.player.firstName || '')
      })
  }, [playersAtSession, searchText, allClubPlayersDocs, courts])

  const renderTeamChip = (playerId, statusObj, isCompleted) => {
    const p = getPlayer(playerId)
    const hasLeft = !isCompleted && statusObj?.state === 'left'
    return (
      <div className={`wl-player-chip ${hasLeft ? 'wl-player-chip-left' : ''}`} key={playerId}>
        <img src={getPhoto(p)} alt={getShortName(p)} draggable={false} />
        <div className="wl-player-chip-info">
          <span className={`wl-player-chip-name ${hasLeft ? 'wl-name-left' : ''}`}>
            {getShortName(p)}
          </span>
          {!isCompleted && renderStatusPill(statusObj)}
        </div>
      </div>
    )
  }

  const renderEmptySlotChip = (label) => (
    <div className="wl-player-chip wl-player-chip-empty">
      <span>+ {label}</span>
    </div>
  )

  const renderWishCard = ({ game, evalData }) => {
    const { isReady, isCompleted, isPlayed, isFull, hasLeftPlayer, playerStatuses, conflicts } = evalData
    const cardClass = [
      'wl-game-card',
      isReady ? 'wl-card-ready' : '',
      isCompleted ? 'wl-card-completed' : '',
      !isCompleted && hasLeftPlayer ? 'wl-card-left-warning' : ''
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <div className={cardClass} key={game.id}>
        <div className="wl-card-top-row">
          <div className="wl-card-badges">
            {isCompleted ? (
              <span className="wl-card-state wl-state-done">
                ✅ {isPlayed ? (isEn ? 'Played' : 'שוחק') : (isEn ? 'Sent to Court' : 'נשלח למגרש')}
              </span>
            ) : hasLeftPlayer ? (
              <span className="wl-card-state wl-state-left">
                🚪 {isEn ? 'Player Left Session' : 'שחקן עזב את האימון'}
              </span>
            ) : isReady ? (
              <span className="wl-card-state wl-state-ready">
                🟢 {isEn ? 'Ready Now!' : 'מוכן למשחק!'}
              </span>
            ) : !isFull ? (
              <span className="wl-card-state wl-state-partial">
                🧩 {isEn ? `Partial (${(game.aTeam?.length || 0) + (game.bTeam?.length || 0)}/4)` : `חלקי (${(game.aTeam?.length || 0) + (game.bTeam?.length || 0)}/4)`}
              </span>
            ) : (
              <span className="wl-card-state wl-state-waiting">
                ⏳ {isEn ? 'Waiting for Players' : 'ממתין לשחקנים'}
              </span>
            )}

            {!isCompleted && conflicts.length > 0 && (
              <span
                className="wl-conflict-tag"
                title={isEn ? 'Player matchmaking restriction detected' : 'קיימת הגבלת שיבוץ בין שחקנים במשחק זה'}
              >
                ⚠️ {isEn ? 'Restriction' : 'הגבלת שיבוץ'}
              </span>
            )}
          </div>

          <div className="wl-card-icon-actions">
            {!isCompleted && (
              <button
                type="button"
                className="wl-icon-btn"
                onClick={() => openEditBuilder(game)}
                title={isEn ? 'Edit game' : 'ערוך משחק'}
              >
                ✏️
              </button>
            )}
            {isCompleted && (
              <button
                type="button"
                className="wl-icon-btn"
                onClick={() => onRestoreWishGame(game.id)}
                title={isEn ? 'Restore / Play again' : 'החזר לרשימה / משחק חוזר'}
              >
                ↺
              </button>
            )}
            <button
              type="button"
              className="wl-icon-btn wl-icon-delete"
              onClick={() => onDeleteWishGame(game.id)}
              title={isEn ? 'Delete' : 'מחק'}
            >
              🗑
            </button>
          </div>
        </div>

        <div className="wl-card-teams">
          <div className="wl-team-box">
            {(game.aTeam || []).map((id) => renderTeamChip(id, playerStatuses[id], isCompleted))}
            {Array.from({ length: Math.max(0, 2 - (game.aTeam?.length || 0)) }).map((_, i) => (
              <div key={`a-empty-${i}`}>{renderEmptySlotChip(isEn ? 'Open' : 'פנוי')}</div>
            ))}
          </div>

          <div className="wl-vs-divider">VS</div>

          <div className="wl-team-box">
            {(game.bTeam || []).map((id) => renderTeamChip(id, playerStatuses[id], isCompleted))}
            {Array.from({ length: Math.max(0, 2 - (game.bTeam?.length || 0)) }).map((_, i) => (
              <div key={`b-empty-${i}`}>{renderEmptySlotChip(isEn ? 'Open' : 'פנוי')}</div>
            ))}
          </div>
        </div>

        {/* Bottom action bar: Launch to court OR Auto-fill */}
        {!isCompleted && (isReady || !isFull) && (
          <div className="wl-card-footer">
            {!isFull && (
              <button
                type="button"
                className="wl-action-btn wl-btn-autofill"
                onClick={() => handleCardAutoFill(game)}
              >
                🪄 {isEn ? 'Auto-Fill Remaining' : 'מלא אוטומטית'}
              </button>
            )}

            {isReady && (
              <div className="wl-launch-group">
                {emptyCourts.length > 0 ? (
                  <>
                    <span className="wl-launch-label">{isEn ? 'Send to Court:' : 'שלח למגרש:'}</span>
                    {emptyCourts.map((c) => (
                      <button
                        type="button"
                        key={c.id}
                        className="wl-action-btn wl-btn-launch"
                        onClick={() => onLaunchWishGame(game, c.id)}
                      >
                        {getCourtButtonLabel(c)}
                      </button>
                    ))}
                  </>
                ) : (
                  <span className="wl-no-court-hint">
                    {isEn ? 'No empty court available right now' : 'אין מגרש פנוי כרגע'}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <motion.div
      className="modal-background"
      variants={backdropVar}
      initial="hidden"
      animate="visible"
      exit="hidden"
      onClick={done}
      style={{ direction: isEn ? 'ltr' : 'rtl' }}
    >
      <motion.div
        variants={modalVar}
        className="wishlist-modal-container"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="wl-header">
          <h2 className="wl-title">
            ⭐ {isEn ? 'Planned Games Wish List' : 'רשימת משחקים מתוכננים'}
          </h2>
          <div className="wl-header-actions">
            {view === 'list' ? (
              <button type="button" className="wl-primary-btn" onClick={openNewBuilder}>
                + {isEn ? 'Add Game' : 'הוסף משחק'}
              </button>
            ) : (
              <button
                type="button"
                className="wl-secondary-btn"
                onClick={() => {
                  setView('list')
                  setNotice('')
                }}
              >
                {isEn ? '← Back to List' : '→ חזרה לרשימה'}
              </button>
            )}
            <button type="button" className="btn wl-close-btn" onClick={done}>
              X
            </button>
          </div>
        </div>

        {notice && <div className="wl-notice-banner">{notice}</div>}

        {/* LIST VIEW */}
        {view === 'list' && (
          <div className="wl-list-body">
            {activeWishes.length === 0 && completedWishes.length === 0 ? (
              <div className="wl-empty-state">
                <div className="wl-empty-icon">⭐</div>
                <p>
                  {isEn
                    ? 'No planned games yet. Add games you want to happen during this session—even for players currently on court!'
                    : 'עדיין אין משחקים ברשימה. ניתן להוסיף כאן משחקים שתרצה שיתקיימו במהלך האימון — גם עבור שחקנים שמשחקים כרגע במגרש!'}
                </p>
                <button type="button" className="wl-primary-btn" onClick={openNewBuilder}>
                  + {isEn ? 'Add First Game' : 'הוסף משחק ראשון'}
                </button>
              </div>
            ) : (
              <>
                {activeWishes.length > 0 && (
                  <div className="wl-section">
                    <div className="wl-section-header">
                      {isEn ? `Upcoming Wishes (${activeWishes.length})` : `משחקים ממתינים למימוש (${activeWishes.length})`}
                    </div>
                    <div className="wl-cards-stack">{activeWishes.map(renderWishCard)}</div>
                  </div>
                )}

                {completedWishes.length > 0 && (
                  <div className="wl-section wl-section-completed">
                    <div className="wl-section-header">
                      ✅ {isEn ? `Played / Sent (${completedWishes.length})` : `שוחקו / נשלחו (${completedWishes.length})`}
                    </div>
                    <div className="wl-cards-stack">{completedWishes.map(renderWishCard)}</div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* BUILDER VIEW */}
        {view === 'builder' && (
          <div className="wl-builder-body">
            <div className="wl-builder-preview">
              <div
                className={`wl-builder-side ${activeSide === 'a' ? 'wl-side-active' : ''}`}
                onClick={() => setActiveSide('a')}
              >
                <div className="wl-builder-side-title">
                  {isEn ? 'Team A' : 'קבוצה א'} ({aTeam.length}/2)
                </div>
                <div className="wl-builder-slots">
                  {[0, 1].map((idx) => {
                    const pid = aTeam[idx]
                    const p = pid ? getPlayer(pid) : null
                    return p ? (
                      <button
                        type="button"
                        key={pid}
                        className="wl-slot-filled"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleTogglePlayer(pid)
                        }}
                        title={isEn ? 'Click to remove' : 'לחץ להסרה'}
                      >
                        <img src={getPhoto(p)} alt={getShortName(p)} draggable={false} />
                        <span>{getShortName(p)}</span>
                        <span className="wl-slot-x">✕</span>
                      </button>
                    ) : (
                      <div key={`a-slot-${idx}`} className="wl-slot-empty">
                        {isEn ? 'Tap player' : 'בחר שחקן'}
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="wl-builder-center-controls">
                <div className="wl-vs-divider">VS</div>
                {aTeam.length + bTeam.length < 4 && (
                  <button
                    type="button"
                    className="wl-action-btn wl-btn-autofill"
                    onClick={handleBuilderAutoFill}
                    title={isEn ? 'Fill remaining slots automatically' : 'השלם שחקנים חסרים אוטומטית'}
                  >
                    🪄 {isEn ? 'Auto-Fill' : 'מלא אוטומטית'}
                  </button>
                )}
              </div>

              <div
                className={`wl-builder-side ${activeSide === 'b' ? 'wl-side-active' : ''}`}
                onClick={() => setActiveSide('b')}
              >
                <div className="wl-builder-side-title">
                  {isEn ? 'Team B' : 'קבוצה ב'} ({bTeam.length}/2)
                </div>
                <div className="wl-builder-slots">
                  {[0, 1].map((idx) => {
                    const pid = bTeam[idx]
                    const p = pid ? getPlayer(pid) : null
                    return p ? (
                      <button
                        type="button"
                        key={pid}
                        className="wl-slot-filled"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleTogglePlayer(pid)
                        }}
                        title={isEn ? 'Click to remove' : 'לחץ להסרה'}
                      >
                        <img src={getPhoto(p)} alt={getShortName(p)} draggable={false} />
                        <span>{getShortName(p)}</span>
                        <span className="wl-slot-x">✕</span>
                      </button>
                    ) : (
                      <div key={`b-slot-${idx}`} className="wl-slot-empty">
                        {isEn ? 'Tap player' : 'בחר שחקן'}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            {builderEval.conflicts.length > 0 && (
              <div className="wl-conflict-banner">
                ⚠️{' '}
                {isEn
                  ? 'Heads up: one or more selected players have a matchmaking restriction (you can still save if intentional).'
                  : 'שימת לב: קיימת הגבלת שיבוץ בין חלק מהשחקנים שנבחרו (עדיין ניתן לשמור במידת הצורך).'}
              </div>
            )}

            <div className="wl-builder-toolbar">
              <input
                type="text"
                className="wl-search-input"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={isEn ? 'Search players in session...' : 'חיפוש שחקן באימון...'}
              />
              <div className="wl-builder-save-btns">
                {(aTeam.length > 0 || bTeam.length > 0) && (
                  <button
                    type="button"
                    className="wl-secondary-btn"
                    onClick={() => {
                      setATeam([])
                      setBTeam([])
                      setActiveSide('a')
                      setNotice('')
                    }}
                  >
                    {isEn ? 'Clear' : 'נקה'}
                  </button>
                )}
                <button
                  type="button"
                  className="wl-primary-btn"
                  disabled={aTeam.length + bTeam.length === 0}
                  onClick={handleSave}
                >
                  ✓ {editingId ? (isEn ? 'Update Game' : 'עדכן משחק') : (isEn ? 'Save to Wish List' : 'שמור לרשימה')}
                </button>
              </div>
            </div>

            <div className="wl-picker-grid">
              {pickerPlayers.length === 0 ? (
                <div className="wl-picker-empty">
                  {isEn ? 'No players in session match your search.' : 'לא נמצאו שחקנים באימון.'}
                </div>
              ) : (
                pickerPlayers.map(({ player, status }) => {
                  const inA = aTeam.includes(player.id)
                  const inB = bTeam.includes(player.id)
                  const selected = inA || inB
                  const wishCount = activeWishCountByPlayer[player.id] || 0

                  return (
                    <button
                      type="button"
                      key={player.id}
                      className={`wl-picker-card ${selected ? 'wl-picker-selected' : ''}`}
                      onClick={() => handleTogglePlayer(player.id)}
                    >
                      <img src={getPhoto(player)} alt={getFullName(player)} draggable={false} />
                      <div className="wl-picker-info">
                        <div className="wl-picker-name">
                          {getFullName(player)}
                          {player.isCoach && (
                            <span className="wl-coach-tag">{isEn ? 'Coach' : 'מאמן'}</span>
                          )}
                        </div>
                        <div className="wl-picker-meta">
                          {renderStatusPill(status)}
                          {wishCount > 0 && (
                            <span className="wl-wish-count-pill" title={isEn ? 'Already in wish list' : 'כבר ברשימת המשחקים'}>
                              ⭐ {wishCount}
                            </span>
                          )}
                        </div>
                      </div>
                      {selected && (
                        <span className="wl-selected-side-badge">
                          {inA ? (isEn ? 'A' : 'א') : (isEn ? 'B' : 'ב')}
                        </span>
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}
