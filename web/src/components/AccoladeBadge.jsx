import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { accoladeColor, accoladeDescription, accoladeTitle, t } from '../i18n.js'

function accoladeValue(award) {
  const value = Number(award.value)
  if (award.metric === 'teamfight_presence' || award.metric === 'gold_share') return `${(value * 100).toFixed(1)}%`
  if (award.metric === 'cs_min') return `${value.toFixed(1)} CS/min`
  return Number.isInteger(value) ? new Intl.NumberFormat().format(value) : value.toFixed(2)
}

export default function AccoladeBadge({ award, lang, playerCount, playerId }) {
  const badgeRef = useRef(null)
  const tooltipRef = useRef(null)
  const [active, setActive] = useState(false)
  const [position, setPosition] = useState({ left: 0, top: 0 })

  useLayoutEffect(() => {
    if (!active || !badgeRef.current || !tooltipRef.current) return undefined

    const place = () => {
      const badge = badgeRef.current?.getBoundingClientRect()
      const tooltip = tooltipRef.current?.getBoundingClientRect()
      if (!badge || !tooltip) return

      const margin = 12
      const gap = 10
      const left = Math.max(margin, Math.min(
        badge.left + (badge.width - tooltip.width) / 2,
        window.innerWidth - tooltip.width - margin,
      ))
      const below = badge.bottom + gap
      const top = below + tooltip.height <= window.innerHeight - margin
        ? below
        : Math.max(margin, badge.top - tooltip.height - gap)
      setPosition({ left, top })
    }

    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [active, award, lang])

  if (!award) return <span className="g-accolade-cell" />

  const title = accoladeTitle(lang, award.key)
  const safePlayerId = String(playerId || award.key).replace(/[^a-zA-Z0-9_-]/g, '-')
  const tooltipId = `accolade-tip-${safePlayerId}-${award.key}`
  return (
    <span className="g-accolade-cell">
      <button
        ref={badgeRef}
        type="button"
        className={`accolade-badge ${award.polarity}`}
        style={{ '--accolade-color': accoladeColor(award.key) }}
        aria-describedby={tooltipId}
        onMouseEnter={() => setActive(true)}
        onMouseLeave={() => setActive(false)}
        onFocus={() => setActive(true)}
        onBlur={() => setActive(false)}
      >
        {title}
      </button>
      {active && createPortal(
        <div
          ref={tooltipRef}
          className="accolade-tooltip accolade-tooltip-portal"
          id={tooltipId}
          role="tooltip"
          style={{ '--accolade-color': accoladeColor(award.key), left: position.left, top: position.top }}
        >
          <strong>{title}</strong>
          <span>{accoladeDescription(lang, award)}</span>
          <b>{accoladeValue(award)}</b>
          <small>{t(lang, 'accoladePlace')}: #{award.rank}/{playerCount}</small>
        </div>,
        document.body,
      )}
    </span>
  )
}
