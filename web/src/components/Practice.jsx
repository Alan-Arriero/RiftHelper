import { useEffect, useRef, useState } from 'react'
import { ARENA_SIZE, SPELLS, drawArena, newArena, pointerTarget, stepArena } from './practiceEngine.js'
import './practice.css'

const defaults = { spells: SPELLS.map(s => s.id), centered: false, sound: true, volume: 35, speed: 260, ring: true, guides: false, performance: false }
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} }
const levelLabel = n => (n / 2).toFixed(n % 2 ? 1 : 0)
const words = {
  en: {
    eyebrow: 'TRAINING LAB', title: 'Practice arena', intro: 'Train your movement and reaction time against familiar skillshots.',
    start: 'Start training', resume: 'Resume', pause: 'Pause', restart: 'Restart', ready: 'Ready to train?', hint: 'Right-click in the arena to move. Avoid the indicators.',
    challenge: 'Challenge', free: 'Free practice', mode: 'Training mode', spells: 'Skillshots', spellHint: 'Choose which abilities can appear.',
    level: 'Starting difficulty', unlocked: 'Unlock the next level every 30 seconds in Challenge.', locked: 'Locked',
    options: 'Arena settings', centered: 'Follow player camera', sound: 'Sound effects', volume: 'Volume', speed: 'Movement speed',
    ring: 'Click indicator', guides: '45° movement guides', performance: 'Performance mode', lives: 'Lives', dodged: 'Dodged', time: 'Time',
    over: 'Training complete', lost: 'Out of lives. Your difficulty is saved for the next run.', restartHint: 'Start again',
    next: 'Next level in', max: 'Maximum difficulty', allOff: 'Select at least one skillshot.', paused: 'Paused',
  },
  es: {
    eyebrow: 'LABORATORIO DE ENTRENAMIENTO', title: 'Arena de práctica', intro: 'Entrena el movimiento y tus reflejos con habilidades conocidas.',
    start: 'Empezar entrenamiento', resume: 'Continuar', pause: 'Pausar', restart: 'Reiniciar', ready: '¿Listo para entrenar?', hint: 'Haz clic derecho en la arena para moverte. Evita los indicadores.',
    challenge: 'Desafío', free: 'Práctica libre', mode: 'Modo de entrenamiento', spells: 'Habilidades', spellHint: 'Elige qué habilidades pueden aparecer.',
    level: 'Dificultad inicial', unlocked: 'Desbloquea el siguiente nivel cada 30 segundos en Desafío.', locked: 'Bloqueado',
    options: 'Ajustes de arena', centered: 'Cámara centrada en el jugador', sound: 'Efectos de sonido', volume: 'Volumen', speed: 'Velocidad de movimiento',
    ring: 'Indicador de clic', guides: 'Guías de movimiento a 45°', performance: 'Modo rendimiento', lives: 'Vidas', dodged: 'Evitadas', time: 'Tiempo',
    over: 'Entrenamiento terminado', lost: 'Sin vidas. Se guardó la dificultad para la próxima partida.', restartHint: 'Volver a empezar',
    next: 'Siguiente nivel en', max: 'Dificultad máxima', allOff: 'Selecciona al menos una habilidad.', paused: 'En pausa',
  },
}

function makeAudio() {
  let context
  const play = (kind, volume) => {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) return
      context ||= new Audio()
      if (context.state === 'suspended') context.resume().catch(() => {})
      const now = context.currentTime
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const notes = { cast: [460, 690, 0.09], luxE: [420, 840, 0.24], luxR: [350, 1100, 0.28], ezQ: [720, 980, 0.09], ahriQ: [620, 880, 0.16], brandW: [220, 480, 0.17], chogathQ: [260, 120, 0.18], impact: [280, 95, 0.16], dodge: [740, 1040, 0.12], hit: [180, 75, 0.19], click: [560, 420, 0.045] }
      const [from, to, duration] = notes[kind] || notes.click
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(from, now)
      oscillator.frequency.exponentialRampToValueAtTime(to, now + duration)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume / 100 * 0.13), now + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
      oscillator.connect(gain); gain.connect(context.destination)
      oscillator.start(now); oscillator.stop(now + duration + 0.01)
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
    } catch {}
  }
  return { play, close: () => { context?.close().catch(() => {}); context = null } }
}

export default function Practice({ lang }) {
  const w = words[lang] || words.en
  const [settings, setSettings] = useState(() => ({ ...defaults, ...read('rh-practice-settings', {}) }))
  const [unlocked, setUnlocked] = useState(() => Math.max(0, Math.min(10, Number(read('rh-practice-unlocked', 0)) || 0)))
  const [level, setLevel] = useState(() => Math.max(0, Math.min(10, Number(read('rh-practice-resume', 0)) || 0, unlocked)))
  const [mode, setMode] = useState('challenge')
  const [phase, setPhase] = useState('ready')
  const [stats, setStats] = useState({ lives: 3, elapsed: 0, dodged: 0, level })
  const canvas = useRef(null)
  const arena = useRef(newArena(level))
  const config = useRef(settings)
  const phaseRef = useRef(phase)
  const modeRef = useRef(mode)
  const sound = useRef(null)
  const best = useRef(unlocked)
  config.current = settings
  phaseRef.current = phase
  modeRef.current = mode
  useEffect(() => { save('rh-practice-settings', settings) }, [settings])
  useEffect(() => {
    sound.current = makeAudio()
    return () => sound.current?.close()
  }, [])
  const play = kind => {
    if (config.current.sound) sound.current?.play(kind, config.current.volume)
  }
  useEffect(() => {
    const el = canvas.current
    const ctx = el.getContext('2d')
    let frame, last = 0, lastPaint = 0, lastUi = 0
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    el.width = ARENA_SIZE.width * ratio
    el.height = ARENA_SIZE.height * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const tick = time => {
      const dt = last ? Math.min((time - last) / 1000, 0.05) : 0
      last = time
      const a = arena.current
      if (phaseRef.current === 'running') {
        stepArena(a, dt, config.current, play)
        if (modeRef.current === 'challenge') {
          const next = Math.min(10, Math.floor(a.elapsed / 30) + a.startLevel)
          if (next > a.level) {
            a.level = next
            best.current = Math.max(best.current, next)
            setUnlocked(best.current)
            save('rh-practice-unlocked', best.current)
            save('rh-practice-resume', next)
          }
          if (a.lives <= 0) {
            save('rh-practice-resume', a.level)
            setLevel(a.level)
            phaseRef.current = 'over'
            setPhase('over')
          }
        } else a.lives = 3
      }
      if (!config.current.performance || time - lastPaint >= 33) {
        drawArena(ctx, a, config.current)
        lastPaint = time
      }
      if (time - lastUi > 100) {
        setStats({ lives: a.lives, elapsed: a.elapsed, dodged: a.dodged, level: a.level })
        lastUi = time
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const pauseOnBlur = () => {
      if (phaseRef.current === 'running') { phaseRef.current = 'paused'; setPhase('paused') }
    }
    const visibility = () => { if (document.hidden) pauseOnBlur() }
    const key = e => {
      if (e.code === 'Space' && !['INPUT', 'BUTTON', 'SELECT'].includes(document.activeElement?.tagName)) {
        if (phaseRef.current === 'running' || phaseRef.current === 'paused') {
          e.preventDefault()
          const next = phaseRef.current === 'running' ? 'paused' : 'running'
          phaseRef.current = next; setPhase(next)
        }
      }
    }
    window.addEventListener('blur', pauseOnBlur)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('keydown', key)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('blur', pauseOnBlur)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('keydown', key)
    }
  }, [])
  const begin = () => {
    if (!settings.spells.length) return
    if (phase !== 'paused') {
      const a = newArena(level)
      a.startLevel = level
      arena.current = a
    }
    play('click')
    phaseRef.current = 'running'; setPhase('running')
  }
  const reset = () => {
    arena.current = newArena(level)
    phaseRef.current = 'ready'; setPhase('ready')
  }
  const change = (key, value) => setSettings(s => ({ ...s, [key]: value }))
  const toggleSpell = id => change('spells', settings.spells.includes(id) ? settings.spells.filter(s => s !== id) : [...settings.spells, id])
  const move = e => {
    if (e.button !== 2 && e.pointerType !== 'touch') return
    e.preventDefault()
    if (phaseRef.current !== 'running') return
    const rect = e.currentTarget.getBoundingClientRect()
    pointerTarget(arena.current, (e.clientX - rect.left) / rect.width * ARENA_SIZE.width, (e.clientY - rect.top) / rect.height * ARENA_SIZE.height, settings.centered)
    play('click')
  }
  const toggles = [['centered', w.centered], ['sound', w.sound], ['ring', w.ring], ['guides', w.guides], ['performance', w.performance]]
  return <section className="practice-page">
    <header className="practice-heading"><span>{w.eyebrow}</span><h1>{w.title}</h1><p>{w.intro}</p></header>
    <div className="practice-layout">
      <div className="practice-main">
        <div className="practice-hud">
          <div><small>{w.lives}</small><strong className="practice-hearts">{mode === 'free' ? '∞' : '♥'.repeat(stats.lives) + '♡'.repeat(Math.max(0, 3 - stats.lives))}</strong></div>
          <div><small>{w.time}</small><strong>{Math.floor(stats.elapsed / 60)}:{String(Math.floor(stats.elapsed % 60)).padStart(2, '0')}</strong></div>
          <div><small>{w.dodged}</small><strong>{stats.dodged}</strong></div>
          <div><small>{w.level}</small><strong>★ {levelLabel(stats.level)}</strong></div>
        </div>
        <div className="practice-arena">
          <canvas ref={canvas} aria-label={w.hint} onPointerDown={move} onContextMenu={e => e.preventDefault()} />
          {phase !== 'running' && <div className="practice-overlay">
            <div className="practice-overlay-card">
              <strong>{phase === 'over' ? w.over : phase === 'paused' ? w.paused : w.ready}</strong>
              <p>{phase === 'over' ? w.lost : w.hint}</p>
              <button onClick={begin} disabled={!settings.spells.length}>{phase === 'over' ? w.restartHint : phase === 'paused' ? w.resume : w.start}</button>
            </div>
          </div>}
        </div>
        <div className="practice-controls">
          <span>{stats.level < 10 && mode === 'challenge' ? w.next + ' ' + Math.max(0, 30 - Math.floor(stats.elapsed % 30)) + 's' : mode === 'challenge' ? w.max : w.free}</span>
          {phase === 'running' && <button onClick={() => { phaseRef.current = 'paused'; setPhase('paused') }}>{w.pause}</button>}
          <button onClick={reset}>{w.restart}</button>
        </div>
      </div>
      <aside className="practice-settings">
        <h2>{w.mode}</h2>
        <div className="practice-segments">{[['challenge', w.challenge], ['free', w.free]].map(([id, label]) => <button key={id} disabled={phase === 'running' || phase === 'paused'} className={mode === id ? 'selected' : ''} onClick={() => { setMode(id); reset() }}>{label}</button>)}</div>
        <h2>{w.spells}</h2><p>{w.spellHint}</p>
        <div className="practice-spells">{SPELLS.map(s => <button key={s.id} className={settings.spells.includes(s.id) ? 'selected' : ''} aria-pressed={settings.spells.includes(s.id)} onClick={() => toggleSpell(s.id)}><i style={{ background: s.color }} />{s.name}<span>{settings.spells.includes(s.id) ? '✓' : '+'}</span></button>)}</div>
        {!settings.spells.length && <p role="alert">{w.allOff}</p>}
        <h2>{w.level}</h2><p>{w.unlocked}</p>
        <div className="practice-levels">{Array.from({ length: 11 }, (_, n) => <button key={n} disabled={n > unlocked || phase === 'running' || phase === 'paused'} title={n > unlocked ? w.locked : '★ ' + levelLabel(n)} className={level === n ? 'selected' : ''} onClick={() => { setLevel(n); arena.current = newArena(n); setPhase('ready'); save('rh-practice-resume', n) }}>{levelLabel(n)} ★</button>)}</div>
        <h2>{w.options}</h2>
        {toggles.map(([key, label]) => <label className="practice-toggle" key={key}><span>{label}</span><input type="checkbox" checked={settings[key]} onChange={e => change(key, e.target.checked)} /></label>)}
        <label className="practice-range"><span>{w.volume} <b>{settings.volume}%</b></span><input type="range" min="0" max="100" value={settings.volume} onChange={e => change('volume', +e.target.value)} /></label>
        <label className="practice-range"><span>{w.speed} <b>{settings.speed}</b></span><input type="range" min="160" max="450" step="10" value={settings.speed} onChange={e => change('speed', +e.target.value)} /></label>
      </aside>
    </div>
  </section>
}
