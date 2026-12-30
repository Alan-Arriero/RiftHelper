export const SPELLS = [
  { id: 'luxE', name: 'Lux E', color: '#b985ff', kind: 'orb' },
  { id: 'luxR', name: 'Lux R', color: '#ffe18a', kind: 'beam' },
  { id: 'ezQ', name: 'Ezreal Q', color: '#48e7ff', kind: 'line' },
  { id: 'ahriQ', name: 'Ahri Q', color: '#ff72bc', kind: 'return' },
  { id: 'brandW', name: 'Brand W', color: '#ff8249', kind: 'fire' },
  { id: 'veigarE', name: 'Veigar E', color: '#b289ff', kind: 'ring' },
  { id: 'chogathQ', name: "Cho’Gath Q", color: '#c4f15b', kind: 'rupture' },
]

let W = 1000, H = 560
const WORLD_W = 1000, WORLD_H = 560
const pacing = [
  [115, 5.8, 2.5], [135, 5.3, 2.35], [155, 4.8, 2.2], [180, 4.35, 2.05],
  [210, 3.95, 1.9], [255, 3.45, 1.7], [310, 2.95, 1.5], [375, 2.35, 1.25],
  [465, 1.65, 1.05], [560, 1.05, 0.85],
]
const predictionChance = [0, 0.08, 0.16, 0.24, 0.34, 0.46, 0.58, 0.72, 0.88, 0.98]
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const segmentDistance = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return distance(p, lerp(a, b, t))
}

export function newArena(level = 0) {
  const player = { x: WORLD_W / 2, y: WORLD_H / 2 }
  return { player, target: { ...player }, level, lives: 3, elapsed: 0, spawn: 1.5, threats: [], pending: [], dodgesByRank: Array(10).fill(0), dodged: 0, invulnerable: 0, click: null }
}

export function camera(arena, fixedPlayer) {
  return fixedPlayer
    ? { x: arena.player.x - W / 2, y: arena.player.y - H / 2 }
    : { x: (WORLD_W - W) / 2, y: (WORLD_H - H) / 2 }
}

export function pointerTarget(arena, x, y, centered) {
  const cam = camera(arena, centered)
  arena.target = {
    x: clamp(x + cam.x, Math.max(18, cam.x + 18), Math.min(WORLD_W - 18, cam.x + W - 18)),
    y: clamp(y + cam.y, Math.max(18, cam.y + 18), Math.min(WORLD_H - 18, cam.y + H - 18)),
  }
  arena.click = { ...arena.target, age: 0 }
}

export function predictPosition(arena, seconds, speed, cam) {
  const p = arena.player, target = arena.target
  const d = distance(p, target)
  const point = d > 0 ? lerp(p, target, Math.min(1, speed * seconds / d)) : { ...p }
  return {
    x: clamp(point.x, Math.max(18, cam.x + 18), Math.min(WORLD_W - 18, cam.x + W - 18)),
    y: clamp(point.y, Math.max(18, cam.y + 18), Math.min(WORLD_H - 18, cam.y + H - 18)),
  }
}

function edgeDistance(p, dx, dy, cam) {
  const x = dx > 0 ? (cam.x + W - p.x) / dx : dx < 0 ? (cam.x - p.x) / dx : Infinity
  const y = dy > 0 ? (cam.y + H - p.y) / dy : dy < 0 ? (cam.y - p.y) / dy : Infinity
  return Math.max(0, Math.min(x, y)) + 35
}

function spawnThreat(arena, settings) {
  const choices = SPELLS.filter(s => settings.spells.includes(s.id))
  if (!choices.length) return
  const spell = choices[Math.floor(Math.random() * choices.length)]
  const p = arena.player, cam = camera(arena, settings.centered)
  const angle = Math.random() * Math.PI * 2
  let dx = Math.cos(angle), dy = Math.sin(angle)
  const reach = Math.hypot(W, H) + 120
  const moving = spell.kind === 'line' || spell.kind === 'return'
  const [speed, , warning] = pacing[arena.level] || pacing[0]
  const leadTime = moving ? clamp(edgeDistance(p, dx, dy, cam) / speed, 0.35, 1.6) : warning + (spell.kind === 'orb' ? 0.8 : 0)
  const predicted = distance(p, arena.target) > 12 && Math.random() < predictionChance[arena.level]
  const aim = predicted ? predictPosition(arena, leadTime, settings.speed, cam) : { ...p }
  const edge = edgeDistance(p, dx, dy, cam)
  const launch = { x: p.x + dx * edge, y: p.y + dy * edge }
  if (moving) {
    const length = distance(launch, aim) || 1
    dx = (launch.x - aim.x) / length
    dy = (launch.y - aim.y) / length
  }
  const origin = moving ? launch : {
    x: aim.x + dx * edgeDistance(aim, dx, dy, cam),
    y: aim.y + dy * edgeDistance(aim, dx, dy, cam),
  }
  const far = edgeDistance(aim, -dx, -dy, cam)
  const start = moving ? origin : { x: aim.x + dx * reach, y: aim.y + dy * reach }
  const end = moving ? { x: aim.x - dx * far, y: aim.y - dy * far } : { x: aim.x - dx * reach, y: aim.y - dy * reach }
  const travel = distance(origin, aim) / (200 + arena.level * 22)
  const radius = spell.kind === 'ring' ? 105 : spell.kind === 'fire' ? 82 : 68
  const threat = { ...spell, age: 0, start, end, origin, center: aim, angle, speed, radius, rank: arena.level, hit: false, predicted }
  if (spell.kind === 'orb') {
    threat.travel = travel
    threat.duration = travel + warning + 0.24
  } else if (spell.kind === 'beam') {
    threat.duration = warning + 0.22
  } else if (spell.kind === 'ring') {
    threat.duration = warning + 0.45
  } else if (spell.kind === 'fire' || spell.kind === 'rupture') {
    threat.duration = warning + 0.23
  } else {
    threat.duration = distance(start, end) / speed * (spell.kind === 'return' ? 2 : 1)
  }
  arena.threats.push(threat)
}

function projectile(t) {
  const fraction = clamp(t.age * t.speed / distance(t.start, t.end), 0, 2)
  return lerp(t.start, t.end, fraction > 1 ? 2 - fraction : fraction)
}

function dangerous(t, p) {
  if (t.kind === 'orb') return t.age >= t.duration - 0.24 && distance(p, t.center) < t.radius + 12
  if (t.kind === 'ring') return t.age >= t.duration - 0.45 && Math.abs(distance(p, t.center) - t.radius) < 19
  if (t.kind === 'beam') return t.age >= t.duration - 0.22 && segmentDistance(p, t.start, t.end) < 33
  if (t.kind === 'fire' || t.kind === 'rupture') return t.age >= t.duration - 0.23 && distance(p, t.center) < t.radius + 12
  return distance(p, projectile(t)) < 25
}

export function stepArena(arena, dt, settings, onSound) {
  const p = arena.player
  const d = distance(p, arena.target)
  const move = Math.min(d, settings.speed * dt)
  if (d > 0) {
    p.x += (arena.target.x - p.x) / d * move
    p.y += (arena.target.y - p.y) / d * move
  }
  arena.elapsed += dt
  arena.invulnerable = Math.max(0, arena.invulnerable - dt)
  if (arena.click && (arena.click.age += dt) > 0.55) arena.click = null
  arena.spawn -= dt
  if (arena.spawn <= 0) {
    spawnThreat(arena, settings)
    onSound(arena.threats[arena.threats.length - 1]?.id || 'cast')
    arena.spawn = (pacing[arena.level] || pacing[0])[1] * (0.95 + Math.random() * 0.1)
    if (arena.level >= 7 && Math.random() < [0.35, 0.65, 0.9][arena.level - 7]) arena.pending.push(0.35)
    if (arena.level === 9 && Math.random() < 0.4) arena.pending.push(0.7)
  }
  arena.pending = (arena.pending || []).filter(delay => {
    if (delay > dt) return true
    spawnThreat(arena, settings)
    onSound(arena.threats[arena.threats.length - 1]?.id || 'cast')
    return false
  }).map(delay => delay - dt)
  for (const t of arena.threats) {
    t.age += dt
    if (!t.cued && ['orb', 'beam', 'fire', 'rupture', 'ring'].includes(t.kind) && t.age >= t.duration - 0.24) {
      t.cued = true
      onSound('impact')
    }
    if (!t.hit && dangerous(t, p)) {
      t.hit = true
      if (arena.invulnerable <= 0) {
        arena.lives -= 1
        arena.invulnerable = 0.8
        onSound('hit')
      }
    }
  }
  arena.threats = arena.threats.filter(t => {
    if (t.age < t.duration) return true
    if (!t.hit) { arena.dodged++; arena.dodgesByRank[t.rank]++; onSound('dodge') }
    return false
  })
}

export function drawArena(ctx, arena, settings) {
  const cam = camera(arena, settings.centered)
  ctx.clearRect(0, 0, W, H)
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#101629'); bg.addColorStop(1, '#080d19')
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.translate(-cam.x, -cam.y)
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(77, 185, 218, .12)'
  ctx.beginPath()
  for (let x = Math.floor(cam.x / 40) * 40; x <= cam.x + W; x += 40) { ctx.moveTo(x, cam.y); ctx.lineTo(x, cam.y + H) }
  for (let y = Math.floor(cam.y / 40) * 40; y <= cam.y + H; y += 40) { ctx.moveTo(cam.x, y); ctx.lineTo(cam.x + W, y) }
  ctx.stroke()
  ctx.strokeStyle = '#43859a'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, WORLD_W, WORLD_H)
  if (settings.guides) {
    ctx.strokeStyle = 'rgba(152, 128, 255, .18)'
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      ctx.moveTo(arena.player.x, arena.player.y)
      ctx.lineTo(arena.player.x + Math.cos(a) * 150, arena.player.y + Math.sin(a) * 150)
    }
    ctx.stroke()
  }
  for (const t of arena.threats) {
    ctx.save()
    ctx.strokeStyle = t.color; ctx.fillStyle = t.color
    if (t.kind === 'ring') {
      const active = t.age >= t.duration - 0.45
      ctx.globalAlpha = active ? 0.95 : 0.4
      ctx.lineWidth = active ? 16 : 3
      if (!active) ctx.setLineDash([9, 7])
      ctx.beginPath(); ctx.arc(t.center.x, t.center.y, t.radius, 0, Math.PI * 2); ctx.stroke()
      ctx.setLineDash([])
    } else if (t.kind === 'beam') {
      ctx.globalAlpha = t.age >= t.duration - 0.22 ? 0.95 : 0.22
      ctx.lineWidth = t.age >= t.duration - 0.22 ? 48 : 56
      ctx.beginPath(); ctx.moveTo(t.start.x, t.start.y); ctx.lineTo(t.end.x, t.end.y); ctx.stroke()
      ctx.globalAlpha = 0.9; ctx.lineWidth = 2
      ctx.setLineDash(t.age < t.duration - 0.22 ? [12, 8] : [])
      ctx.stroke(); ctx.setLineDash([])
    } else if (t.kind === 'orb' && t.age < t.travel) {
      const q = lerp(t.origin, t.center, t.age / t.travel)
      ctx.shadowColor = t.color; ctx.shadowBlur = 18
      ctx.beginPath(); ctx.arc(q.x, q.y, 12, 0, Math.PI * 2); ctx.fill()
    } else if (['orb', 'fire', 'rupture'].includes(t.kind)) {
      const active = t.age >= t.duration - 0.24
      const charge = t.kind === 'orb'
        ? clamp((t.age - t.travel) / (t.duration - t.travel - 0.24), 0, 1)
        : clamp(t.age / t.duration, 0, 1)
      ctx.globalAlpha = active ? 0.72 : 0.17
      ctx.beginPath(); ctx.arc(t.center.x, t.center.y, t.radius, 0, Math.PI * 2); ctx.fill()
      ctx.globalAlpha = 0.9; ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(t.center.x, t.center.y, t.radius, 0, Math.PI * 2); ctx.stroke()
      ctx.lineWidth = 3
      ctx.beginPath(); ctx.arc(t.center.x, t.center.y, t.radius * charge, 0, Math.PI * 2); ctx.stroke()
    } else {
      const q = projectile(t)
      ctx.shadowColor = t.color; ctx.shadowBlur = 14
      ctx.globalAlpha = 0.9
      ctx.beginPath(); ctx.arc(q.x, q.y, 10, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()
  }
  if (arena.click && settings.ring) {
    ctx.strokeStyle = '#65f5ff'; ctx.globalAlpha = 1 - arena.click.age / 0.55
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(arena.click.x, arena.click.y, 8 + arena.click.age * 36, 0, Math.PI * 2); ctx.stroke()
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = arena.invulnerable > 0 ? '#ff688e' : '#6ef5ff'
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 18
  ctx.beginPath(); ctx.arc(arena.player.x, arena.player.y, 13, 0, Math.PI * 2); ctx.fill()
  ctx.shadowBlur = 0; ctx.strokeStyle = '#e5ffff'; ctx.lineWidth = 2
  ctx.stroke()
  ctx.restore()
}

export const ARENA_SIZE = { width: W, height: H }

export function resizeArenaViewport(width, height, arena, centered) {
  if (!width || !height) return
  H = W * height / width
  ARENA_SIZE.height = H
  if (arena && !centered) {
    const cam = camera(arena, false)
    const minY = Math.max(18, cam.y + 18)
    const maxY = Math.min(WORLD_H - 18, cam.y + H - 18)
    arena.player.y = clamp(arena.player.y, minY, maxY)
    arena.target.y = clamp(arena.target.y, minY, maxY)
  }
}
