import { fetchSummoner } from './api.js'

export function loadVodsRaw() {
  try { return JSON.parse(localStorage.getItem('rh-vods') || '[]') } catch { return [] }
}

export function saveVodsRaw(vods) {
  localStorage.setItem('rh-vods', JSON.stringify(vods))
  window.dispatchEvent(new Event('rh-vods-changed'))
}

function mapPlayer(p) {
  return {
    name: p.player_name || '',
    champion: p.champion || '',
    championIcon: p.champion_icon || '',
    kills: p.kills || 0,
    deaths: p.deaths || 0,
    assists: p.assists || 0,
    cs: p.cs || 0,
    gold: p.gold || 0,
    items: (p.items || []).map(it => it ? (it.src || '') : '').filter(Boolean),
    isPlayer: p.is_player || false,
    lane: p.team_position || p.lane || p.role || '',
  }
}

export function buildTeamsFromMatch(match) {
  const bluePlayers = (match.players || []).filter(p => p.team === 100)
  const redPlayers = (match.players || []).filter(p => p.team === 200)
  const blueWins = bluePlayers.length > 0 ? bluePlayers[0].win : false
  return {
    team1: bluePlayers.map(mapPlayer),
    team2: redPlayers.map(mapPlayer),
    winner: blueWins ? 1 : 2,
    durationSec: match.duration_sec || 0,
  }
}



export async function retryPendingMatches(summoner, excludeIds = []) {
  const vods = loadVodsRaw()
  const pending = vods.filter(v => v.pendingMatch)
  if (!pending.length || !summoner) return pending.length





  const claimed = new Set(
    vods.filter(v => !v.pendingMatch).map(v => v.matchId).filter(Boolean)
  )
  const now = Date.now()

  let fresh = null
  try {




    const need = Math.min(Math.max(pending.length, 1), 5)
    const data = await fetchSummoner(summoner.name, summoner.tag, need, 0, true)
    fresh = data.matches || []
  } catch {
    return pending.length
  }

  let changed = false
  for (const vod of pending) {



    if (vod.pendingAt && now - vod.pendingAt > 2 * 60 * 60 * 1000) {
      vod.pendingMatch = false
      vod.bindFailed = true
      changed = true
      continue
    }



    if (/practice|custom/i.test(String(vod.queue || ''))) {
      vod.pendingMatch = false
      changed = true
      continue
    }
    const champ = vod.pendingChampion || vod.champion || ''
    const cand = fresh.find(m =>
      m.match_id &&
      !claimed.has(m.match_id) &&
      m.match_id !== vod.matchId &&
      !excludeIds.includes(m.match_id) &&
      (!champ || !m.champion || String(m.champion).toLowerCase() === String(champ).toLowerCase())
    )
    if (!cand) continue
    claimed.add(cand.match_id)
    const t = buildTeamsFromMatch(cand)
    vod.matchId = cand.match_id
    vod.duration = t.durationSec || vod.duration
    vod.winner = t.winner
    vod.team1 = t.team1
    vod.team2 = t.team2
    const me = (cand.players || []).find(p => p.is_player || (summoner.puuid && p.puuid === summoner.puuid) || String(p.player_name || '').toLowerCase() === String(summoner.name || '').toLowerCase())
    if (me) {
      vod.result = me.win ? 'win' : 'loss'
      vod.kda = `${me.kills || 0}/${me.deaths || 0}/${me.assists || 0}`
      vod.champion = vod.champion || me.champion || ''
      vod.championIcon = vod.championIcon || me.champion_icon || ''
      const mrole = (me.team_position || me.position || me.role || '').toUpperCase()
      if (mrole) vod.role = mrole === 'MIDDLE' ? 'MID' : mrole === 'UTILITY' ? 'SUPPORT' : mrole === 'BOT' ? 'BOTTOM' : mrole
    }
    vod.pendingMatch = false
    changed = true
  }
  if (changed) saveVodsRaw(vods)
  return vods.filter(v => v.pendingMatch).length
}







let lastRoleBackfill = 0

export async function backfillVodRoles(summoner, { maxPages = 5, cooldownMs = 10 * 60 * 1000 } = {}) {
  const now = Date.now()
  if (now - lastRoleBackfill < cooldownMs) return
  lastRoleBackfill = now
  const vods = loadVodsRaw()
  const missing = vods.filter(v => !v.role && v.matchId)
  if (!missing.length || !summoner || !summoner.name) return
  const want = new Set(missing.map(v => v.matchId))
  const found = new Map()
  const count = 20
  for (let start = 0; start < maxPages * count && found.size < want.size; start += count) {
    let data
    try { data = await fetchSummoner(summoner.name, summoner.tag, count, start, true) } catch { break }
    const ms = data.matches || []
    for (const m of ms) {
      if (!want.has(m.match_id)) continue
      const me = (m.players || []).find(p =>
        p.is_player ||
        (summoner.puuid && p.puuid === summoner.puuid) ||
        String(p.player_name || '').toLowerCase() === String(summoner.name || '').toLowerCase()
      )
      if (me) found.set(m.match_id, me)
    }
    if (ms.length < count) break
  }
  if (!found.size) return
  let changed = false
  for (const vod of vods) {
    const me = found.get(vod.matchId)
    if (!me || vod.role) continue
    const raw = (me.team_position || me.lane || me.position || me.role || '').toUpperCase()
    if (!raw || raw === 'NONE') continue
    vod.role = raw === 'MIDDLE' ? 'MID' : raw === 'UTILITY' ? 'SUPPORT' : raw === 'BOT' ? 'BOTTOM' : raw
    changed = true
  }
  if (changed) saveVodsRaw(vods)
}
