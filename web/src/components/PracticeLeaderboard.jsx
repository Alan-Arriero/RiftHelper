import { useEffect, useState } from 'react'
import { fetchRanking, flushScores, playerIdentity, clearPlayerIdentity, resolvePlayer, POINTS } from './practiceLeaderboard.js'
import { isTauri, getRiotClientSession } from '../tauri.js'

export default function PracticeLeaderboard({ lang }) {
  const es = lang === 'es'
  const [player, setPlayer] = useState(playerIdentity)
  const [name, setName] = useState(player.name)
  const [detected, setDetected] = useState(false)
  const [identityError, setIdentityError] = useState(false)
  const [ranking, setRanking] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    const refresh = () => fetchRanking().then(data => {
      if (active) { setRanking(data); setError(false) }
    }).catch(() => { if (active) setError(true) })
    const update = () => { void refresh() }
    window.addEventListener('practice-ranking-updated', update)
    const initialize = async () => {
      if (isTauri()) {
        const result = await getRiotClientSession()
        const session = result?.ok && result.session
        if (!active) return
        if (session?.game_name && session?.game_tag) {
          const id = session.game_name + '#' + session.game_tag
          setDetected(true)
          setName(id)
          if (playerIdentity().name.toLowerCase() !== id.toLowerCase()) {
            clearPlayerIdentity()
            setPlayer(playerIdentity())
          }
          try {
            const next = await resolvePlayer(session.game_name, session.game_tag)
            if (active) setPlayer(next)
          } catch { if (active) setIdentityError(true) }
        } else {
          clearPlayerIdentity()
          setPlayer(playerIdentity())
          setName('')
        }
      }
      if (!active) return
      await flushScores()
      await refresh()
    }
    void initialize()
    return () => { active = false; window.removeEventListener('practice-ranking-updated', update) }
  }, [])
  const refreshRankingAfterIdentity = async () => {
    const data = await fetchRanking()
    setRanking(data)
    setError(false)
  }
  const own = ranking?.own
  const inTop = own && own.place <= 10
  return <section className="practice-ranking">
    <div className="practice-ranking-head">
      <div><h2>{es ? 'Clasificación de práctica' : 'Practice leaderboard'}</h2>
      <p>{es ? 'Puntos acumulados en Desafío. Cada esquiva vale más en rangos altos.' : 'Points accumulate in Challenge. Dodges earn more at higher ranks.'}</p></div>
      {detected ? <p>{es ? 'Cuenta detectada' : 'Detected account'} · {name}</p> : <form onSubmit={async e => {
        e.preventDefault()
        const split = name.lastIndexOf('#')
        if (split < 1 || split === name.length - 1) { setIdentityError(true); return }
        try {
          const next = await resolvePlayer(name.slice(0, split), name.slice(split + 1))
          setPlayer(next)
          setName(next.name)
          setIdentityError(false)
          await refreshRankingAfterIdentity()
        } catch { setIdentityError(true) }
      }}>
        <label>Riot ID<input value={name} onChange={e => setName(e.target.value)} placeholder="Name#TAG" maxLength={49} required /></label>
        <button type="submit">{es ? 'Guardar' : 'Save'}</button>
      </form>}
    </div>
    <details className="practice-ranking-rules">
      <summary>{es ? 'Puntos por rango' : 'Points by rank'}</summary>
      <p>{(es
        ? ['Hierro', 'Bronce', 'Plata', 'Oro', 'Platino', 'Esmeralda', 'Diamante', 'Maestro', 'Gran Maestro', 'Challenger']
        : ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Challenger']
      ).map((rank, index) => rank + ' +' + POINTS[index]).join(' · ')}</p>
    </details>
    {identityError && <p role="status">{es ? 'No se pudo vincular el Riot ID. Usa nombre#etiqueta y comprueba la conexión.' : 'Could not link the Riot ID. Use name#tag and check the connection.'}</p>}
    {!player.id && <p>{es ? 'Vincula tu Riot ID para guardar puntos.' : 'Link your Riot ID to save points.'}</p>}
    {error ? <p role="status">{es ? 'Clasificación no disponible. Se reintentará al volver a abrir práctica.' : 'Leaderboard unavailable. It will retry when you reopen practice.'}</p>
      : !ranking ? <p>{es ? 'Cargando…' : 'Loading…'}</p>
      : <div className="practice-ranking-list">
        {ranking.top.length === 0 && <p>{es ? 'Todavía no hay puntuaciones.' : 'No scores yet.'}</p>}
        {ranking.top.map(row => <div key={row.place} className={'practice-ranking-row' + (inTop && row.place === own.place ? ' current' : '')}>
          <b>#{row.place}</b><span>{row.name}</span><strong>{row.score.toLocaleString(lang)}</strong>
        </div>)}
        {!inTop && <div className="practice-ranking-row current own">
          <b>{own ? '#' + own.place : '—'}</b><span>{player.name} · {es ? 'Tú' : 'You'}</span><strong>{(own?.score || 0).toLocaleString(lang)}</strong>
        </div>}
      </div>}
  </section>
}
