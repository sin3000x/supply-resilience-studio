import { useState } from 'react'
import { ArrowRight, Check, Minus, Plus, X } from 'lucide-react'
import { translator } from '../../i18n'
import { formatCostMultiplier, formatDeltaDays, formatKm } from '../../map/compare-model'
import { detourChipLabels, withDetourEstimate } from '../../map/detour-labels'
import { modeTitle, routeModeTitle, transportChain } from '../../map/mode-labels'
import type { CompareRoute, GraphNode, Leg } from '../../map/types'
import { routeRoleLabel } from '../../services/laneRoutes'
import { nodeName } from '../../services/multimodalDataService'
import { resourcesPending } from '../../services/businessBackupEvaluation'
import { routeTitle } from '../../services/routeDecisions'
import type { Language } from '../../types'
import { Badge } from '../ui'
import { RouteCalculation } from './RouteCalculation'
import { roleLabel } from './RouteComparison'

export function SelectedRouteCard({
  corridor,
  badges,
  select,
  pairedBadge,
  route,
  baseline,
  replacing,
  badge,
  leg,
  language,
  names,
  adopted,
  close,
  adopt,
}: {
  corridor?: string[]
  badges: ReadonlyMap<string, string>
  select: (id: string) => void
  pairedBadge?: string
  route: CompareRoute
  baseline?: CompareRoute
  replacing: boolean
  badge?: string
  leg?: Leg
  language: Language
  names: ReadonlyMap<string, GraphNode>
  adopted: boolean
  close: () => void
  adopt?: () => void
}) {
  const zh = language === 'zh',
    t = translator(language)
  const [expanded, setExpanded] = useState(false)
  const label = (id: string) => {
    const node = names.get(id)
    return node ? nodeName(node, language) : id
  }
  const deltaDays = baseline && +(route.metrics.transitDays - baseline.metrics.transitDays).toFixed(1)
  const deltaCost =
    baseline && baseline.metrics.costIndex > 0
      ? Math.round((route.metrics.costIndex / baseline.metrics.costIndex - 1) * 100)
      : undefined
  const days = route.metrics.transitDays.toLocaleString(language, { maximumFractionDigits: 1 })
  const cost = route.metrics.costIndex.toLocaleString(language, { maximumFractionDigits: 2 })
  return (
    <article
      className="selected-route-card surface"
      aria-label={zh ? '选中路线详情' : 'Selected route details'}
    >
      <div className="selected-route-head">
        <div className="route-detail-title" title={`${routeTitle(route)[language]}\n${route.nodeSequence.join(' → ')}`}>
          {badge && (
            <span
              className={`route-code-badge ${
                route.businessMeta
                  ? route.businessMeta.availability === 'blocked'
                    ? 'business-blocked'
                    : 'business'
                  : 'system'
              }`}
            >
              {badge}
            </span>
          )}
          <strong>{routeTitle(route)[language]}</strong>
        </div>
        <button className="icon-button" aria-label={t('close')} onClick={close}>
          <X size={14} />
        </button>
      </div>
      <div className="route-detail-body">
        {corridor && corridor.length > 1 && (
          <div className="chip-row">
            <small>同走廊</small>
            {corridor.map((id) => (
              <button
                key={id}
                className={`legend-toggle${id === route.routeId ? ' active' : ''}`}
                aria-pressed={id === route.routeId}
                onClick={() => select(id)}
              >
                {badges.get(id)}
              </button>
            ))}
          </div>
        )}
        {pairedBadge && <small>当前对照 · {pairedBadge}</small>}
        <div className="chip-row">
          {route.businessMeta ? (
            <>
              <Badge tone="good">{zh ? '业务备选' : 'Business backup'}</Badge>
              <Badge tone={route.businessMeta.role === 'primary' ? 'guarded' : 'plain'}>
                {routeRoleLabel(route.businessMeta.role, language)}
              </Badge>
              <Badge tone={route.businessMeta.availability === 'available' ? 'good' : 'critical'}>
                {route.businessMeta.availability === 'available'
                  ? zh
                    ? '路径未受阻'
                    : 'Available'
                  : zh
                    ? '路径受阻'
                    : 'Blocked'}
              </Badge>
            </>
          ) : (
            <>
              <Badge tone="violet">{zh ? '系统推演' : 'System route'}</Badge>
              <Badge tone={route.isAffected ? 'critical' : 'guarded'}>
                {roleLabel(route.compareRole, language)}
              </Badge>
            </>
          )}
          {route.modeled && <Badge>{zh ? '估算' : 'Estimated'}</Badge>}
          {detourChipLabels(route, label, language).map((chip) => (
            <Badge key={chip} tone="high">
              {chip}
            </Badge>
          ))}
        </div>
        {route.legs.length > 0 && (
          <div className="transport-chain" aria-label={zh ? '运输链' : 'Transport chain'}>
            {transportChain(route)
              .steps.map((mode) => modeTitle(mode, language))
              .join(' → ')}
          </div>
        )}
        {route.businessMeta && (
          <div className="route-checkpoints" style={{ marginTop: 4 }}>
            {route.businessMeta.availability === 'blocked' ? (
              <small className="business-blocker-list">
                {zh ? '受阻节点：' : 'Blocked by: '}
                {route.businessMeta.blockedBy.map((b) => b.label).join('、')}
              </small>
            ) : (
              <small>
                {zh
                  ? `${resourcesPending(route.businessMeta.resourceReadiness) ? '资源待落实' : '资源配置'} · 清关 ${route.businessMeta.resourceReadiness.filledCustoms}/${route.businessMeta.resourceReadiness.totalGateways} · 运力 ${route.businessMeta.resourceReadiness.filledSegments}/${route.businessMeta.resourceReadiness.totalSegments}`
                  : `Resources · Customs ${route.businessMeta.resourceReadiness.filledCustoms}/${route.businessMeta.resourceReadiness.totalGateways} · Capacity ${route.businessMeta.resourceReadiness.filledSegments}/${route.businessMeta.resourceReadiness.totalSegments}`}
              </small>
            )}
          </div>
        )}
        <div className="selected-route-metrics">
          <div>
            <small>{zh ? '总里程' : 'Total distance'}</small>
            <strong>{formatKm(route.metrics.distanceKm)}</strong>
          </div>
          <div>
            <small>{zh ? '预计时效' : 'Estimated transit'}</small>
            <strong>
              {days} {zh ? '天' : 'd'}
            </strong>
            {route.showDelta && <small>{formatDeltaDays(route.deltaDays, language)}</small>}
          </div>
          <div
            title={
              zh ? '成本指数为相对值，仅用于方案之间横向比较' : 'Relative cost index (baseline ocean = 1.00)'
            }
          >
            <small>{zh ? '成本指数' : 'Cost index'}</small>
            <strong>{cost}</strong>
            {route.showDelta && <small>{formatCostMultiplier(route.costMultiplier)}</small>}
          </div>
        </div>
        {baseline && deltaDays !== undefined && (
          <div className="route-reference">
            <small>
              {zh
                ? `${transportChain(route).key === transportChain(baseline).key ? '对比' : '无同类主线，参考'}${routeModeTitle(baseline, language)}主线`
                : 'Primary reference'}{' '}
              · {baseline.metrics.transitDays.toFixed(1)} {t('days')}
              {baseline.isAffected && (zh ? '（受阻）' : ' (blocked)')}
            </small>
            <div>
              {zh ? '相比主线' : 'Difference'} · {deltaDays > 0 ? '+' : ''}
              {deltaDays} {t('days')}
              {deltaCost !== undefined && (
                <>
                  {' '}
                  · {zh ? '成本指数' : 'Cost index'} {deltaCost > 0 ? '+' : ''}
                  {deltaCost}%
                </>
              )}
            </div>
          </div>
        )}
        {!!route.chokepoints.length && (
          <div className="route-checkpoints">
            <small>{zh ? '经由咽喉' : 'Passages'}</small>{' '}
            {route.chokepoints.map((cp) => nodeName(cp, language)).join(' · ')}
          </div>
        )}
        {!!route.transfers?.length && (
          <div className="route-checkpoints">
            <small>{zh ? '换装' : 'Transfers'}</small>{' '}
            {route.transfers.map((transfer, index) => (
              <span key={index}>
                {index > 0 ? ' · ' : ''}
                {label(transfer.at)} {modeTitle(transfer.fromMode, language)} →{' '}
                {modeTitle(transfer.toMode, language)} ({transfer.dwellDays} {zh ? '天' : 'd'})
              </span>
            ))}
          </div>
        )}
        {leg && (
          <p className="selected-segment">
            {withDetourEstimate(
              `${modeTitle(leg.mode, language)} · ${label(leg.from)} → ${label(leg.to)} · ${formatKm(leg.distanceKm)}`,
              leg,
              language,
            )}
          </p>
        )}
        <button
          className="text-button route-segments-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minus size={14} /> : <Plus size={14} />}{' '}
          {zh ? '途经节点与分段' : 'Waypoints and segments'} ({route.legs.length})
        </button>
        {expanded && (
          <div className="route-segments">
            <p>{route.nodeSequence.map(label).join(' → ')}</p>
            <ol>
              {route.legs.map((segment, index) => (
                <li key={index} className={segment === leg ? 'selected' : ''}>
                  {withDetourEstimate(
                    `${modeTitle(segment.mode, language)} · ${label(segment.from)} → ${label(segment.to)} · ${formatKm(segment.distanceKm)}`,
                    segment,
                    language,
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
        <RouteCalculation route={route} />
      </div>
      {adopt ? (
        <button
          className={`button ${adopted ? 'adopted' : 'primary'}`}
          onClick={adopt}
          title={adopted ? t('undoAdopt') : undefined}
        >
          {adopted ? <Check size={14} /> : <ArrowRight size={14} />}
          {adopted
            ? `${t('routeAdopted')} · ${t('undoAdopt')}`
            : replacing
              ? zh
                ? '替换本线路已采纳方案'
                : 'Replace adopted route'
              : t('adopt')}
        </button>
      ) : (
        route.businessMeta?.availability === 'blocked' && (
          <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            {zh ? '路径受阻，无法采纳' : 'This business route is blocked and cannot be adopted.'}
          </p>
        )
      )}
    </article>
  )
}
