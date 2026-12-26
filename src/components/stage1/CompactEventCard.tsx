import { ChevronDown, MapPin, Waves, ShieldAlert, Wind, ChartNoAxesCombined } from 'lucide-react'
import { translator } from '../../i18n'
import type { AppState, ReferenceLane, RiskEvent } from '../../types'
import { laneLabel, severity, stampLabel, uniqueLanes } from '../../services/scenarioCatalog'
import { Badge } from '../ui'
import { EventScoreBreakdownPanel } from './RiskScoreBreakdown'

export const iconByChannel = { maritime: Waves, policy: ShieldAlert, weather: Wind, market: ChartNoAxesCombined }

export function CompactEventCard({
  event,
  lanes,
  language,
  checked,
  toggle,
  expanded,
  expand,
  onHover,
  onOpenModel,
}: {
  event: RiskEvent
  lanes: ReferenceLane[]
  language: AppState['language']
  checked: boolean
  toggle: () => void
  expanded: boolean
  expand: () => void
  onHover: (id: string | null) => void
  onOpenModel: () => void
}) {
  const t = translator(language)
  const zh = language === 'zh'
  const Icon = iconByChannel[event.channel]
  const laneCount = uniqueLanes(event.lanes).length
  const distinct = event.lanes.filter((item, index, list) => list.findIndex(entry => entry.id === item.id) === index)

  return (
    <article
      className={`rail-event-card ${checked ? 'selected' : ''}`}
      onMouseEnter={() => onHover(event.id)}
      onMouseLeave={() => onHover(null)}
    >
      <div className="rail-event-click" onClick={toggle}>
        <div className="event-meta">
          <label onClick={e => e.stopPropagation()}>
            <input type="checkbox" checked={checked} onChange={toggle} aria-label={event.title[language]} />
            <Badge tone="plain">
              <Icon size={11} />
              {t(event.channel)}
            </Badge>
          </label>
          <button
            type="button"
            className={`event-score event-score-btn tone-${severity(event.score)}`}
            onClick={e => {
              e.stopPropagation()
              expand()
            }}
            aria-expanded={expanded}
            title={zh ? '查看评分依据' : 'View score rationale'}
          >
            <i />
            {t(severity(event.score))}
            <b className="tnum">{event.score}</b>
          </button>
        </div>
        <h3>{event.title[language]}</h3>
        <p className="rail-event-summary">{event.summary[language]}</p>
      </div>

      <div className="rail-event-foot">
        <span className="rail-lane-badge" title={`${laneCount} ${t('laneImpact')}`}>
          <MapPin size={11} />
          {laneCount} {zh ? '条线路' : 'lanes'}
        </span>
        <time className="code muted" title={stampLabel(event.date)}>
          {event.date.slice(5, 16).replace('T', ' ')}
        </time>
        <button
          type="button"
          className="text-button rail-expand-btn"
          onClick={expand}
          aria-expanded={expanded}
        >
          {zh ? '依据·证据' : 'Score·Evidence'} <span className="tnum">{event.evidence.length}</span>
          <ChevronDown size={13} className={expanded ? 'rotate' : ''} />
        </button>
      </div>

      {expanded && (
        <div className="evidence-list">
          {event.scoreBreakdown && (
            <EventScoreBreakdownPanel
              breakdown={event.scoreBreakdown}
              language={language}
              onOpenModel={onOpenModel}
            />
          )}
          <div className="evidence-section-label">
            <strong>{zh ? '多源证据' : 'Corroborating evidence'}</strong>
            <span className="code muted">{event.evidence.length}</span>
          </div>
          {event.evidence.map(evidence => (
            <div key={evidence.headline}>
              <small>{evidence.source} · {stampLabel(evidence.date)}</small>
              <p>{evidence.headline}</p>
            </div>
          ))}
          <details>
            <summary>{t('laneImpact')} ({laneCount})</summary>
            <div className="chip-row">
              {distinct.map(item => (
                <Badge key={item.id}>
                  <span title={item.id}>{laneLabel(item.id, language, lanes)}</span>
                  {t(item.mode)} · {t(item.exposure)}
                </Badge>
              ))}
            </div>
          </details>
        </div>
      )}
    </article>
  )
}
