import type { MatchReason } from '../../services/keywordFilter'
import { MatchReasons } from './MatchReasons'
import { EventText } from './EventText'
import { useLayoutEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, MapPin, Waves, ShieldAlert, Wind, ChartNoAxesCombined } from 'lucide-react'
import { translator } from '../../i18n'
import type { AppState, ReferenceLane, RiskEvent } from '../../types'
import { anchors, laneLabel, severity, stampLabel, uniqueLanes } from '../../services/scenarioCatalog'
import { Badge } from '../ui'
import { EventScoreBreakdownPanel } from './RiskScoreBreakdown'

export const iconByChannel = { maritime: Waves, policy: ShieldAlert, weather: Wind, market: ChartNoAxesCombined }

export type EventPanel = 'score' | 'evidence' | 'lanes'

export function CompactEventCard({
  reasons,
  showRuleName,
  event,
  lanes,
  language,
  checked,
  toggle,
  avoided,
  sharedCounts,
  toggleAvoid,
  expanded,
  expand,
  onHover,
  onOpenModel,
  compact = false,
  detailsOpen = false,
  onToggleDetails,
}: {
  reasons?: MatchReason[]
  showRuleName?: boolean
  event: RiskEvent
  lanes: ReferenceLane[]
  language: AppState['language']
  checked: boolean
  avoided: string[]
  sharedCounts: ReadonlyMap<string, number>
  toggleAvoid: (id: string) => void
  toggle: () => void
  expanded?: EventPanel
  expand: (panel: EventPanel) => void
  onHover: (id: string | null) => void
  onOpenModel: () => void
  compact?: boolean
  detailsOpen?: boolean
  onToggleDetails?: () => void
}) {
  const cardRef = useRef<HTMLElement>(null)
  const wasExpanded = useRef(false)
  const panelRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (expanded) panelRef.current?.scrollIntoView({ block: 'nearest' })
    else if (wasExpanded.current) cardRef.current?.scrollIntoView({ block: 'nearest' })
    wasExpanded.current = Boolean(expanded)
  }, [expanded])

  const showScore = expanded === 'score'
  const showLanes = expanded === 'lanes'
  const showEvidence = expanded === 'evidence'
  const t = translator(language)
  const zh = language === 'zh'
  const Icon = iconByChannel[event.channel]
  const eventTime = event.date.slice(0, 16).replace('T', ' ')
  const scoreTone = event.direction === 'positive' ? 'good' : severity(event.score)
  const laneCount = uniqueLanes(event.lanes).length
  const distinct = event.lanes.filter((item, index, list) => list.findIndex(entry => entry.id === item.id) === index)
  const isCollapsed = Boolean(compact && !detailsOpen)

  const option = (id: string, label: string, hint: string) => {
    const count = sharedCounts.get(id) ?? 0
    const shared = count > (checked ? 1 : 0)
    return (
      <label key={id} title={shared ? `共享避让：${count} 个已选事件关联此地点，修改将同步生效。${hint}` : hint}>
        <input type="checkbox" disabled={!checked} checked={avoided.includes(id)} onChange={() => toggleAvoid(id)} />
        {label} {anchors[id].name[language]}
      </label>
    )
  }
  const avoidanceOptions = event.avoidance.length || event.suggestions?.length ? (
    <>
      {event.avoidance.map(id => option(id, '自动避让', '明确通行限制，选中事件时自动勾选，可手动调整'))}
      {event.suggestions?.map(id => option(id, '建议避让', '通行风险提示，未确认封锁。勾选后按避让方案试算'))}
    </>
  ) : null

  if (isCollapsed) {
    return (
      <article
        ref={cardRef}
        className={`rail-event-card compact ${checked ? 'selected' : ''}`}
        onMouseEnter={() => onHover(event.id)}
        onMouseLeave={() => onHover(null)}
      >
        <div className="rail-compact-row" onClick={toggle}>
          <div className="rail-compact-top">
            <input
              type="checkbox"
              checked={checked}
              onChange={toggle}
              onClick={e => e.stopPropagation()}
              aria-label={event.title[language]}
            />
            <h3 className="rail-compact-title" title={event.title[language]}>
              <EventText>{event.title[language]}</EventText>
            </h3>
            <button
              type="button"
              className={`event-score event-score-btn compact tone-${scoreTone}`}
              onClick={e => {
                e.stopPropagation()
                onToggleDetails?.()
                if (expanded !== 'score') expand('score')
              }}
              title={zh ? '查看评分依据' : 'View score rationale'}
            >
              <i />
              {event.direction === 'positive' ? (
                <span>{zh ? '正向' : '+'}</span>
              ) : (
                <b className="tnum">{event.score}</b>
              )}
            </button>
          </div>
          <div className="rail-compact-sub">
            <span>
              <Icon size={11} />
              {t(event.channel === 'market' ? 'demandSignal' : event.channel)}
            </span>
            <span className="tnum">
              {laneCount}
              {zh ? '线' : 'L'}
            </span>
            <button
              type="button"
              className="text-button rail-compact-expand"
              onClick={e => {
                e.stopPropagation()
                onToggleDetails?.()
              }}
              aria-expanded={false}
              title={zh ? '展开详情' : 'Expand details'}
            >
              {zh ? '详情' : 'Details'}
              <ChevronDown size={13} />
            </button>
          </div>
        </div>
        <MatchReasons reasons={reasons} showRuleName={showRuleName} />
        {avoidanceOptions && <div className="event-association">{avoidanceOptions}</div>}
      </article>
    )
  }

  return (
    <article
      ref={cardRef}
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
              {t(event.channel === 'market' ? 'demandSignal' : event.channel)}
            </Badge>
          </label>
          <div className="rail-meta-right">
            <button
              type="button"
              className={`event-score event-score-btn tone-${scoreTone}`}
              onClick={e => {
                e.stopPropagation()
                expand('score')
              }}
              aria-expanded={showScore}
              title={showScore ? (zh ? '收起评分依据' : 'Hide score rationale') : (zh ? '查看评分依据' : 'View score rationale')}
            >
              <i />
              {event.direction === 'positive' ? '正向影响' : t(severity(event.score))}
              <b className="tnum">{event.score}</b>
              <ChevronDown size={14} className={showScore ? 'rotate' : ''} />
            </button>
            {compact && detailsOpen && (
              <button
                type="button"
                className="text-button rail-collapse-btn"
                onClick={e => {
                  e.stopPropagation()
                  onToggleDetails?.()
                }}
                aria-expanded={true}
                title={zh ? '收起详情' : 'Collapse details'}
              >
                <ChevronUp size={14} />
              </button>
            )}
          </div>
        </div>
        <h3><EventText>{event.title[language]}</EventText></h3>
        <p className="rail-event-summary"><EventText>{event.summary[language]}</EventText></p>
      </div>

      <MatchReasons reasons={reasons} showRuleName={showRuleName} />
      <div className="event-association">
        {event.direction === 'positive' && <span>保障资源 {event.entityIds?.length ?? 0} 个节点 · {event.impact?.duration_days ?? '未指定'} 天</span>}
        {event.impact?.demand_delta_pct != null && <span>需求变化 {event.impact.demand_delta_pct}%</span>}
        {event.impact?.capacity_multiplier != null && <span>可用运力 {Math.round(event.impact.capacity_multiplier * 100)}%</span>}
        {event.mapped === false && <span>未匹配地图锚点</span>}
        {avoidanceOptions}
        {event.manualAvoidance?.map(id => option(id, '手动避让', '报道提及该地点的运营风险，勾选后按避让该地点试算'))}
      </div>
      <div className="rail-event-foot">
        <button
          type="button"
          className="text-button rail-expand-btn"
          onClick={() => expand('lanes')}
          aria-expanded={showLanes}
        >
          <MapPin size={13} />
          {laneCount} {zh ? '条线路' : 'lanes'}
          <ChevronDown size={13} className={showLanes ? 'rotate' : ''} />
        </button>
        <time className="code muted" dateTime={event.date} title={`${eventTime} UTC`}>
          {eventTime}
        </time>
        <button
          type="button"
          className="text-button rail-expand-btn"
          onClick={() => expand('evidence')}
          aria-expanded={showEvidence}
        >
          {zh ? '证据' : 'Evidence'} <span className="tnum">{event.evidence.length}</span>
          <ChevronDown size={13} className={showEvidence ? 'rotate' : ''} />
        </button>
      </div>

      {showScore && (
        <div ref={panelRef} className="evidence-list">
          {event.scoreBreakdown ? (
            <EventScoreBreakdownPanel
              breakdown={event.scoreBreakdown}
              language={language}
              onOpenModel={onOpenModel}
            />
          ) : (
            <small>{zh ? '暂无评分明细' : 'Score details unavailable'}</small>
          )}
        </div>
      )}
      {showEvidence && (
        <div ref={panelRef} className="evidence-list">
          <div className="evidence-section-label">
            <strong>[E{event.evidenceIndex}] {event.id}</strong>
          </div>
          {event.evidence.map(evidence => (
            <div key={evidence.headline}>
              <p><EventText>{evidence.headline}</EventText></p>
              <small><EventText>{evidence.source}</EventText> · {stampLabel(evidence.date, true)}</small>
            </div>
          ))}
          {!event.evidence.length && <small>暂无证据</small>}
        </div>
      )}
      {showLanes && (
        <div ref={panelRef} className="evidence-list rail-lanes">
          {!laneCount && <small>暂无关联线路</small>}
          <small>{(['must', 'main', 'shared', 'alt_only'] as const).map(key =>
            [t(key), distinct.filter(item => item.exposure === key).length] as const
          ).filter(([, count]) => count).map(([label, count]) => label + ' ' + count).join(' · ')}</small>
          <div className="rail-lane-rows">
            {event.anchors.map(id => {
              const counts = event.lanes.map(item =>
                lanes.find(lane => lane.id === item.id)?.modes[item.mode]?.anchor_exposure[id])
              const labels = (['must', 'main', 'shared', 'alt_only'] as const).flatMap(key => {
                const count = counts.filter(value => value === key).length
                return count ? [t(key) + ' ' + count] : []
              })
              return labels.length ? <span key={id}>{anchors[id]?.name[language] ?? id} · {labels.join(' / ')}</span> : null
            })}
            {distinct.map(item => (
              <div key={item.id}>
                <span title={item.id}>{laneLabel(item.id, language, lanes)}</span>
                <small>{t(item.mode)} · {t(item.exposure)}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </article>
  )
}
