









const ENGAGEMENT_GAP_SEC = 22


const LEAD_SEC = 10
const TAIL_SEC = 5

function parseEventSec(ev) {
  const tm = typeof ev.time === 'string' ? ev.time.match(/(\d+)\s*:\s*(\d{1,2})/) : null
  if (tm) return Number(tm[1]) * 60 + Number(tm[2])
  const minute = Number(ev.minute)
  if (!Number.isNaN(minute)) return minute * 60
  return null
}

function isPlayer(name, me) {
  return !!name && !!me && String(name).toLowerCase() === String(me).toLowerCase()
}


function collectCombat(events, me) {
  if (!Array.isArray(events)) return []
  const out = []
  for (const ev of events) {
    if (!ev || ev.type !== 'kill') continue
    const sec = parseEventSec(ev)
    if (sec == null) continue
    const killerP = isPlayer(ev.killer?.name, me)
    const victimP = isPlayer(ev.victim?.name, me)
    const assists = (ev.assisters || []).filter(a => a && a.is_player)
    const assistP = assists.length > 0
    if (killerP || victimP || assistP) {
      out.push({
        sec,
        killerP,
        victimP,
        assistP,

        soloKill: killerP && !((ev.assisters || []).length > 0),
        champ: ev.killer?.name || '',
      })
    }
  }
  out.sort((a, b) => a.sec - b.sec)
  return out
}


function groupEngagements(combat) {
  const groups = []
  let cur = null
  for (const c of combat) {
    if (!cur || c.sec - cur.lastSec > ENGAGEMENT_GAP_SEC) {
      if (cur) groups.push(cur.events)
      cur = { lastSec: c.sec, events: [] }
    }
    cur.lastSec = c.sec
    cur.events.push(c)
  }
  if (cur) groups.push(cur.events)
  return groups
}


function score(hl) {
  let s = hl.kills * 10 + hl.assists * 3
  if (hl.solo) s += 8
  if (!hl.died) s += 2
  if (hl.kills >= 3) s += 2
  return s
}



function classifyGroup(events) {
  let kills = 0
  let assists = 0
  let deaths = 0
  let solo = true
  const firstSec = events[0].sec
  const lastSec = events[events.length - 1].sec

  for (const e of events) {
    if (e.killerP) { kills += 1; if (!e.soloKill) solo = false }
    if (e.assistP) assists += 1
    if (e.victimP) deaths += 1
  }
  const died = deaths > 0

  let kind = null
  if (!died && kills >= 2 && solo) kind = 'solo'
  else if (!died && kills >= 2) kind = 'multi'
  else if (!died && assists >= 3 && kills >= 1) kind = 'assist-carry'
  else if (died && kills >= 2) kind = 'multi-die'
  else if (died && kills >= 1 && assists >= 2) kind = 'trade-die'
  else if (!died && kills >= 1 && assists >= 1) kind = 'assist'
  else if (!died && kills >= 1) kind = 'solo'
  if (!kind) return null

  return {
    kind,
    kills,
    assists,
    deaths,
    died,
    solo,
    firstSec,
    lastSec,
    score: 0,
  }
}












export function computeHighlights(events, {
  me,
  gameTimeOffset = 0,
  vodDurationSec = 0,
  max = 3,
  minKills = 1,
  includeDied = true,
  leadSec = LEAD_SEC,
  tailSec = TAIL_SEC,
} = {}) {
  const combat = collectCombat(events, me)
  const highlights = []
  for (const group of groupEngagements(combat)) {
    const hl = classifyGroup(group)
    if (!hl) continue
    if (hl.kills < minKills) continue
    if (!includeDied && hl.died) continue
    hl.score = score(hl)
    highlights.push(hl)
  }
  highlights.sort((a, b) => b.score - a.score)
  const picked = highlights.slice(0, max)

  const offs = Number(gameTimeOffset) || 0
  return picked.map((hl) => ({
    ...hl,

    startSec: hl.firstSec,
    endSec: hl.lastSec,

    startVideoSec: Math.max(0, hl.firstSec - leadSec - offs),
    endVideoSec: Math.max(0, hl.lastSec + tailSec - offs),
  }))
}



const HL_WORDS = {
  en: { killsFew: 'kills', killsOne: 'kill', assistFew: 'assists', assistOne: 'assist', dying: 'dying', with: 'with', solo: 'solo', doubleKill: 'Double kill', tripleKill: 'Triple kill', quadraKill: 'Quadra kill', pentaKill: 'Penta kill' },
  es: { killsFew: 'kills', killsOne: 'kill', assistFew: 'asistencias', assistOne: 'asistencia', dying: 'muriendo', with: 'con', solo: 'solo', doubleKill: 'Doble kill', tripleKill: 'Triple kill', quadraKill: 'Quadra kill', pentaKill: 'Penta kill' },
  pt: { killsFew: 'kills', killsOne: 'kill', assistFew: 'assistências', assistOne: 'assistência', dying: 'morrendo', with: 'com', solo: 'solo', doubleKill: 'Double kill', tripleKill: 'Triple kill', quadraKill: 'Quadra kill', pentaKill: 'Penta kill' },
  fr: { killsFew: 'kills', killsOne: 'kill', assistFew: 'assists', assistOne: 'assist', dying: 'mourant', with: 'avec', solo: 'seul', doubleKill: 'Double kill', tripleKill: 'Triple kill', quadraKill: 'Quadra kill', pentaKill: 'Penta kill' },
  ko: { killsFew: '킬', killsOne: '킬', assistFew: '어시스트', assistOne: '어시스트', dying: '사망', with: '로', solo: '솔로', doubleKill: '더블킬', tripleKill: '트리플킬', quadraKill: '쿼드라킬', pentaKill: '펜타킬' },
}

const noun = (lang, n, few, one) => (n === 1 ? one : few)



function multikillName(w, kills) {
  if (kills <= 1) return null
  if (kills === 2) return w.doubleKill
  if (kills === 3) return w.tripleKill
  if (kills === 4) return w.quadraKill
  return w.pentaKill
}

export function highlightLabel(lang, hl, champion) {
  const w = HL_WORDS[lang] || HL_WORDS.en
  const champ = champion || ''
  const c = champ ? ` ${w.with} ${champ}` : ''
  const dies = hl.died ? ` (${w.dying})` : ''
  let body
  const multi = multikillName(w, hl.kills)
  if (multi) {
    const pre = hl.assists > 0 && hl.kind !== 'solo'
      ? `${hl.assists} ${noun(lang, hl.assists, w.assistFew, w.assistOne)} `
      : ''
    body = `${pre}${multi}${c}`
  } else if (hl.kind === 'assist-carry') {
    body = `${hl.assists} ${noun(lang, hl.assists, w.assistFew, w.assistOne)} ${hl.kills} ${noun(lang, hl.kills, w.killsFew, w.killsOne)}${c}`
  } else if (hl.solo) {
    body = `${hl.kills} ${noun(lang, hl.kills, w.killsFew, w.killsOne)} (${w.solo})${c}`
  } else if (hl.assists > 0) {
    body = `${hl.kills} ${noun(lang, hl.kills, w.killsFew, w.killsOne)} ${hl.assists} ${noun(lang, hl.assists, w.assistFew, w.assistOne)}${c}`
  } else {
    body = `${hl.kills} ${noun(lang, hl.kills, w.killsFew, w.killsOne)}${c}`
  }
  return `${body}${dies}`
}


export function highlightId(vodId, hl) {
  return `${vodId}::${hl.firstSec}`
}
