export const POINTS = [10, 14, 19, 25, 32, 40, 49, 59, 70, 82]
const API = (window.__TAURI_INTERNALS__ ? 'https://rift-helper.com' : '') + '/api/practice/leaderboard'
const PLAYER = 'rh-practice-player'
const QUEUE = 'rh-practice-pending'
let flushing = null

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}

export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = [...bytes].map(n => n.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export function playerIdentity() {
  return read(PLAYER, null) || { id: null, name: '' }
}

export function clearPlayerIdentity() {
  write(PLAYER, { id: null, name: '' })
}

export async function resolvePlayer(name, tag) {
  const response = await fetch(API + '/identity', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, tag })
  })
  if (!response.ok) throw new Error('Riot ID unavailable')
  const player = await response.json()
  write(PLAYER, player)
  return player
}

export const scoreFor = counts => counts.reduce((total, count, rank) => total + count * (POINTS[rank] || 0), 0)

export async function fetchRanking() {
  const id = playerIdentity().id
  const response = await fetch(API + (id ? '?player_id=' + encodeURIComponent(id) : ''))
  if (!response.ok) throw new Error('Leaderboard unavailable')
  return response.json()
}

export function flushScores() {
  if (flushing) return flushing
  flushing = (async () => {
    while (read(QUEUE, []).length) {
      const entry = read(QUEUE, [])[0]
      try {
        const response = await fetch(API, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry)
        })
        if (!response.ok) break
        write(QUEUE, read(QUEUE, []).filter(item => item.run_id !== entry.run_id))
        window.dispatchEvent(new Event('practice-ranking-updated'))
      } catch { break }
    }
  })().finally(() => { flushing = null })
  return flushing
}

export function queueScore(runId, dodges) {
  if (!runId || !scoreFor(dodges)) return
  const player = playerIdentity()
  if (!player.id) return
  const queue = read(QUEUE, [])
  if (!queue.some(item => item.run_id === runId)) {
    write(QUEUE, [...queue, { run_id: runId, player_id: player.id, name: player.name, dodges: [...dodges] }])
  }
  void flushScores()
}
