import { useEffect, useRef, useState } from 'react'

const copy = {
  en: { title: 'Update available', text: 'A new version of RiftHelper is ready to install.', update: 'Update now', later: 'Later', downloading: 'Downloading update', installing: 'Installing and restarting', retry: 'Try again', error: 'The update could not be completed.' },
  es: { title: 'Actualización disponible', text: 'Hay una nueva versión de RiftHelper lista para instalar.', update: 'Actualizar ahora', later: 'Más tarde', downloading: 'Descargando actualización', installing: 'Instalando y reiniciando', retry: 'Reintentar', error: 'No se pudo completar la actualización.' },
}

export default function UpdateNotice({ lang }) {
  const [update, setUpdate] = useState(null)
  const [phase, setPhase] = useState('idle')
  const [progress, setProgress] = useState(0)
  const [knownSize, setKnownSize] = useState(false)
  const running = useRef(false)
  const pending = useRef(null)
  const words = copy[lang] || copy.en

  useEffect(() => {
    let active = true
    let checking = false
    const checkVersion = async () => {
      if (checking || running.current) return
      checking = true
      try {
        const { check } = await import('@tauri-apps/plugin-updater')
        const available = await check({ timeout: 20000 })
        if (!active || running.current || available?.version === pending.current?.version) {
          await available?.close().catch(() => {})
          return
        }
        if (available) {
          const previous = pending.current
          pending.current = available
          setUpdate(available)
          await previous?.close().catch(() => {})
        }
      } catch (error) {
        console.warn('RiftHelper update check unavailable:', error)
      } finally {
        checking = false
      }
    }
    checkVersion()
    const timer = window.setInterval(checkVersion, 5 * 60 * 1000)
    return () => {
      active = false
      window.clearInterval(timer)
      const current = pending.current
      pending.current = null
      current?.close().catch(() => {})
    }
  }, [])

  const later = () => {
    const current = pending.current
    pending.current = null
    setUpdate(null)
    setPhase('idle')
    current?.close().catch(() => {})
  }

  const install = async () => {
    if (!update || running.current) return
    running.current = true
    setPhase('downloading')
    setProgress(0)
    setKnownSize(false)
    let total = 0
    let downloaded = 0
    try {
      const { check } = await import('@tauri-apps/plugin-updater')
      const latest = await check({ timeout: 20000 })
      if (!latest) {
        later()
        running.current = false
        return
      }
      const previous = pending.current
      pending.current = latest
      setUpdate(latest)
      await previous?.close().catch(() => {})
      await latest.downloadAndInstall(event => {
        if (event.event === 'Started') {
          total = event.data.contentLength || 0
          setKnownSize(total > 0)
        }
        if (event.event === 'Progress') {
          downloaded += event.data.chunkLength || 0
          if (total) setProgress(Math.min(100, Math.round(downloaded / total * 100)))
        }
        if (event.event === 'Finished') {
          setProgress(100)
          setPhase('installing')
        }
      })
      setPhase('installing')
      const { relaunch } = await import('@tauri-apps/plugin-process')
      await relaunch()
    } catch (error) {
      console.error('RiftHelper update failed:', error)
      setPhase('error')
      running.current = false
    }
  }

  if (!update) return null
  const busy = phase === 'downloading' || phase === 'installing'
  return (
    <div className="update-overlay">
      <section className="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title">
        <div className={`update-symbol ${busy ? 'working' : ''}`} aria-hidden="true">↻</div>
        <h2 id="update-title">{words.title}</h2>
        <p>{words.text}</p>
        <span className="update-version">RiftHelper {update.version}</span>
        {busy && <div className="update-progress-area" aria-live="polite">
          <div className="update-progress-label"><span>{phase === 'installing' ? words.installing : words.downloading}</span>{(knownSize || phase === 'installing') && <b>{progress}%</b>}</div>
          <div className={'update-progress-track' + (!knownSize && phase === 'downloading' ? ' indeterminate' : '')} role="progressbar" aria-valuenow={knownSize ? progress : undefined} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
        </div>}
        {phase === 'error' && <p className="update-error" role="alert">{words.error}</p>}
        {!busy && <div className="update-actions">
          <button type="button" onClick={later}>{words.later}</button>
          <button type="button" className="update-primary" onClick={install}>{phase === 'error' ? words.retry : words.update}</button>
        </div>}
      </section>
    </div>
  )
}
