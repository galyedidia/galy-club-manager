import { useState } from "react"
import AddPlayer from "../../components/AddPlayer"
import searchPersonImg from '../../assets/person_search.png'
import { motion } from "framer-motion";
import Log from "../../components/LogUtil";
import birdie from '../../assets/birdie.jpg'

export default function AddPlayersModal( { playersNotAtSession, handleAddPlayer, done, isEn }) {
  const backdropVar = {
    hidden:{opacity:0, transition: {duration: 0.15}},
    visible:{opacity:1},
    exit:{opacity:0, transition: {duration: 0.15}}
  }
  const modalVar = {
    hidden:  {opacity: 0, x: "50vw", y: 0, scale: 0 },
    visible: {opacity: 1, x: 0,      y: 0,       scale: 1, transition: {duration: 0.4, type: 'spring'}},
    exit:    {opacity: 0, scale: 0.8, transition: {duration: 0.15}}
  }
  const playerVar = {
    hidden: {opacity:0, scale:0},
    visible: {opacity:1, scale:1, transition: {duration: 0.2}},
    exit: {opacity:0, transition: {duration: 0.1}}
  }
  //States
  const [addNewMember, setAddNewMember] = useState(false)
  const [serachText, setSearchText] = useState('')
  
  const handleAdd = (id) => {
    handleAddPlayer(id)
    setAddNewMember(false)
  }

  const match = (text) => {
    return text.toLowerCase().includes(serachText.toLowerCase())
  }
  const hasPlayerImage = (player) => {
    return !(player.photoURL === '' || player.photoURL === undefined || player.photoURL === null)
  }
  const setDisplayImage = (player) => {
    if (hasPlayerImage(player)) {
      return player.photoURL
    } else {
      return birdie
    }
  }
  const hasAttendedInLast3Months = (player) => {
    if (!player.endedLastGame) return false;
    
    // Convert Firebase Timestamp to JavaScript Date
    let lastAttendedDate;
    if (player.endedLastGame.toDate) {
      // Firebase Timestamp object
      lastAttendedDate = player.endedLastGame.toDate();
    } else {
      // Already a Date object or timestamp in milliseconds
      lastAttendedDate = new Date(player.endedLastGame);
    }
    
    const today = new Date();
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(today.getMonth() - 3);
    
    return lastAttendedDate >= threeMonthsAgo;
  }
  Log('AddPlayersModal','playersNotAtSession',playersNotAtSession)
  const coaches = serachText ==='' ? playersNotAtSession.filter((p)=>p.isCoach) : []

  const allPlayers = playersNotAtSession.filter((p)=>!p.isCoach);
  const compareNames = (a, b) =>
    (a.firstName || '').trim().localeCompare((b.firstName || '').trim(), isEn ? 'en' : 'he', { sensitivity: 'base' });
  const matchesSearch = (p) => match(p.firstName || '') || match(p.familyName || '') || match(p.nickName || '');

  // Separate into two groups: attended in last 3 months vs others
  const recentlyAttended = allPlayers.filter(player => hasAttendedInLast3Months(player)).sort(compareNames);
  const others = allPlayers.filter(player => !hasAttendedInLast3Months(player)).sort(compareNames);

  const filteredRecent = serachText === '' ? recentlyAttended : recentlyAttended.filter(matchesSearch);
  const filteredOthers = serachText === '' ? others : others.filter(matchesSearch);

  const topGroup = [...coaches, ...filteredRecent];
  const totalShown = topGroup.length + filteredOthers.length;
  const showDivider = filteredRecent.length > 0 && filteredOthers.length > 0;
  const noPlayersText = totalShown === 0 ? (allPlayers.length > 0 ? (isEn ? 'No matching Players' : 'לא נמצאו שחקנים מתאימים') : (isEn ? 'All Players are in the session!' : '!כל השחקנים באימון')) : ''

  const renderPlayerItem = (player) => (
    <motion.li 
      layout 
      variants={playerVar} 
      className="li-list" 
      key={player.id}
      onClick={() => handleAddPlayer(player.id)}
    >
      <img src={setDisplayImage(player)} alt="player" draggable={false} />
      <span>{player.isCoach && ' Coach - '} {player.firstName} {player.familyName}{player.nickName ?` (${player.nickName})`:''} </span>
    </motion.li>
  )

  return (
    <motion.div className="modal-background"
      variants={backdropVar}
      initial="hidden"
      animate="visible"
      exit="hidden"
    >
      <motion.div className="add-players-modal-container" variants={modalVar} style={{direction:isEn?'ltr':'rtl'}}>
        <h2>{isEn?'Add Players to Session':'הוספת שחקנים לאימון'}</h2>
        <button className="btn add-players-modal-done" onClick={done}> X </button>
        {!addNewMember && <button className="btn add-players-modal-new-member" onClick={()=>setAddNewMember(true)}>{isEn?' Add a New Club Member! ':'הוספת חבר מועדון חדש'}</button>}
        {addNewMember && <AddPlayer handleAdd={handleAdd} handleCancel={()=>setAddNewMember(false)} isEn={isEn}/>}
        {!addNewMember && <div>
          <span className="add-players-modal-search">
            <input type="text" value={serachText} onChange={(e)=>setSearchText(e.target.value)} />
            <img src={searchPersonImg} alt="search" />
          </span>
          <div className="add-players-modal-cards-container">
            <ul className="add-players-modal-cards-wrapper"> 
              {totalShown === 0 && <div>{noPlayersText}</div>}
              {topGroup.map(renderPlayerItem)}
              {showDivider && (
                <li className="add-players-divider" aria-hidden="true">
                  <span>{isEn ? 'Earlier Players' : 'שחקנים נוספים'}</span>
                </li>
              )}
              {filteredOthers.map(renderPlayerItem)}
            </ul>
          </div>
        </div>}
      </motion.div>
    </motion.div>
  )
}
