import { RouteCalculation } from './RouteCalculation'
import { useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-react'
import { formatDeltaKm, formatKm } from '../../map/compare-model'
import { routeModeTitle } from '../../map/mode-labels'
import type { CompareRole, CompareRoute } from '../../map/types'
import type { Language } from '../../types'
import { routeNodeLabel, routeTitle } from '../../services/routeDecisions'
import { routeRoleLabel } from '../../services/laneRoutes'
import {
  resourcesPending,
  compareMetrics,
  type BusinessBackupEvaluation,
  type EvaluatedBusinessRoute,
  type RouteObjective,
} from '../../services/businessBackupEvaluation'
import { translator } from '../../i18n'
import { Badge, Tabs } from '../ui'

export type CompareTab = 'business' | 'system'

export const roleLabel = (role: CompareRole, language: Language) =>
  ({
    'baseline-affected': ['受阻基线', 'Disrupted baseline'],
    baseline: ['基线', 'Baseline'],
    detour: ['绕行', 'Detour'],
    'land-sub': ['陆路替代', 'Land alternative'],
    via: ['指定中转', 'Via stops'],
    unchanged: ['路径未受阻', 'Available'],
  })[role][language === 'zh' ? 0 : 1]

function verdictBadge(
  businessEval: BusinessBackupEvaluation,
  zh: boolean,
): { tone: 'good' | 'high' | 'critical' | 'guarded' | 'plain'; label: string } {
  const { verdict, availableBackups, totalBackups, blockedBackups } = businessEval
  switch (verdict) {
    case 'all-backups-available':
      return {
        tone: 'good',
        label: zh
          ? `业务备选 ${availableBackups}/${totalBackups} 条均未受阻`
          : `${availableBackups}/${totalBackups} backups available`,
      }
    case 'partial-backups-available':
      return {
        tone: 'high',
        label: zh
          ? `业务备选 ${availableBackups}/${totalBackups} 条未受阻（${blockedBackups} 条受阻）`
          : `${availableBackups}/${totalBackups} backups available (${blockedBackups} blocked)`,
      }
    case 'all-backups-blocked':
      return {
        tone: 'critical',
        label: zh
          ? `业务备选 0/${totalBackups} 条未受阻（全部受阻）`
          : `0/${totalBackups} backups available (all blocked)`,
      }
    case 'no-backups':
      return {
        tone: 'guarded',
        label: zh ? '当前条件下无匹配的业务备选路线' : 'No business backup routes',
      }
    default:
      return {
        tone: 'plain',
        label: zh ? '自定义 OD（无业务配置线路）' : 'Custom OD (no configured lane)',
      }
  }
}

type DeltaTone = 'better' | 'worse' | 'neutral'

function formatSystemDayDelta(
  deltaDaysVsSystem: number | null,
  zh: boolean,
): { text: string; tone: DeltaTone } | null {
  if (deltaDaysVsSystem === null) return null
  // deltaDaysVsSystem = business - system; negative sysDelta means system is faster.
  const sysDelta = +(-deltaDaysVsSystem).toFixed(1)
  if (Math.abs(sysDelta) < 0.05) {
    return { text: zh ? '(0 天)' : '(0d)', tone: 'neutral' }
  }
  const sign = sysDelta > 0 ? '+' : ''
  return {
    text: zh ? `(${sign}${sysDelta.toFixed(1)} 天)` : `(${sign}${sysDelta.toFixed(1)}d)`,
    tone: sysDelta < 0 ? 'better' : 'worse',
  }
}

function formatSystemKmDelta(
  deltaKmVsSystem: number | null,
): { text: string; tone: DeltaTone } | null {
  if (deltaKmVsSystem === null) return null
  const sysDeltaKm = -deltaKmVsSystem
  if (Math.round(sysDeltaKm) === 0) {
    return { text: '(0 km)', tone: 'neutral' }
  }
  return {
    text: `(${formatDeltaKm(sysDeltaKm)})`,
    tone: sysDeltaKm < 0 ? 'better' : 'neutral',
  }
}

function formatSystemCostDelta(
  system: CompareRoute,
  business: CompareRoute,
): { text: string; tone: DeltaTone } | null {
  if (business.metrics.costIndex <= 0) return null
  const ratio = system.metrics.costIndex / business.metrics.costIndex
  return {
    text: `(${ratio.toFixed(2)}×)`,
    tone: ratio < 0.995 ? 'better' : ratio > 1.005 ? 'worse' : 'neutral',
  }
}

function costComparison(system: CompareRoute, business: CompareRoute, zh: boolean) {
  if (business.metrics.costIndex <= 0) return ''
  const ratio = (system.metrics.costIndex / business.metrics.costIndex).toFixed(2)
  return zh ? `系统/业务成本比 ${ratio}×` : `System/business cost ${ratio}×`
}

function compareAgainstBestBackup(
  sysRoute: CompareRoute,
  bestBackup: EvaluatedBusinessRoute | undefined,
  zh: boolean,
) {
  if (!bestBackup) {
    return zh ? '业务无可用备选（系统新方案）' : 'No available backup (new system option)'
  }
  const dayDiff = +(sysRoute.metrics.transitDays - bestBackup.route.metrics.transitDays).toFixed(1)
  const dayText =
    Math.abs(dayDiff) < 0.05
      ? zh
        ? '时效相当'
        : 'Same transit time'
      : dayDiff < 0
        ? zh
          ? `快 ${Math.abs(dayDiff)} 天`
          : `${Math.abs(dayDiff)}d faster`
        : zh
          ? `慢 ${dayDiff} 天`
          : `${dayDiff}d slower`
  const costText = costComparison(sysRoute, bestBackup.route, zh)
  return [dayText, costText].filter(Boolean).join(' / ')
}

function headToHeadNote(
  businessEval: BusinessBackupEvaluation,
  zh: boolean,
  hasModesSelected: boolean,
): string {
  const { verdict, bestAvailableBackup, bestSystemRoute } = businessEval
  if (verdict === 'all-backups-blocked') {
    return hasModesSelected
      ? zh
        ? '业务已有备选均命中受阻节点，需启用系统推演方案。'
        : 'All existing business backups hit avoided anchors; use system-recommended routes.'
      : zh
        ? '业务已有备选均命中受阻节点，请勾选左侧运输方式生成系统替代方案。'
        : 'All existing business backups hit avoided anchors; select transport modes to compute alternatives.'
  }
  if (verdict === 'no-backups') {
    return zh
      ? '没有符合所选运输方式和中转条件的业务备选。'
      : 'No business backup routes are configured for this lane.'
  }
  if (verdict === 'no-lane') {
    return zh
      ? '当前起终点未关联业务配置线路，仅展示系统推演结果。'
      : 'This origin-destination pair is not in the business lane catalog.'
  }
  if (bestAvailableBackup && bestSystemRoute) {
    const dayDiff = +(
      bestAvailableBackup.route.metrics.transitDays - bestSystemRoute.metrics.transitDays
    ).toFixed(1)
    const timePhrase =
      Math.abs(dayDiff) < 0.05
        ? zh
          ? '两者预计时效相当'
          : 'Similar transit time'
        : dayDiff > 0
          ? zh
            ? `系统推荐快 ${dayDiff} 天`
            : `System best is ${dayDiff}d faster`
          : zh
            ? `业务备选快 ${Math.abs(dayDiff)} 天`
            : `Business backup is ${Math.abs(dayDiff)}d faster`
    const costPhrase = costComparison(bestSystemRoute, bestAvailableBackup.route, zh)
    return [timePhrase, costPhrase].filter(Boolean).join(' · ')
  }
  return zh ? '可点击下方路线在地图上对照查看。' : 'Select any route below to compare on the map.'
}

export function RouteComparison({
  objective,
  systemRoutes,
  businessEval,
  updating,
  hasModesSelected = true,
  language,
  pairedId,
  active,
  select,
  tab: controlledTab,
  onTabChange,
  badgeByRouteId,
  hoveredId,
  hoveredIds,
  onHover,
}: {
  objective: RouteObjective
  systemRoutes: CompareRoute[]
  businessEval?: BusinessBackupEvaluation
  updating: boolean
  hasModesSelected?: boolean
  language: Language
  pairedId?: string
  active?: string
  select: (id: string) => void
  tab?: CompareTab
  onTabChange?: (tab: CompareTab) => void
  badgeByRouteId?: Map<string, string>
  hoveredId?: string | null
  hoveredIds?: Set<string>
  onHover?: (id: string | null) => void
}) {
  const zh = language === 'zh'
  const objectiveLabel = translator(language)(objective)
  const [open, setOpen] = useState(true)
  const [internalTab, setInternalTab] = useState<CompareTab>('business')
  const tab = controlledTab ?? internalTab
  const setTab = onTabChange ?? setInternalTab

  const metrics = (route: CompareRoute | null | undefined) =>
    route ? (
      <>
        <strong>
          {route.metrics.transitDays.toFixed(1)} {zh ? '天' : 'd'}
        </strong>
        <small>
          {formatKm(route.metrics.distanceKm)} · {route.metrics.costIndex.toFixed(2)}
        </small>
        <RouteCalculation route={route} />
      </>
    ) : (
      '—'
    )

  const businessRows = [...(businessEval?.backups ?? [])].sort(
    (a, b) =>
      Number(a.availability === 'blocked') - Number(b.availability === 'blocked') ||
      compareMetrics(a.route, b.route, objective),
  )
  const badge = businessEval ? verdictBadge(businessEval, zh) : undefined

  return (
    <section className="route-comparison surface">
      <div className="section-head">
        <div className="section-title">
          <button className="text-button compare-title" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
            <h2>{zh ? '业务备选与系统推演对比' : 'Business backups vs system routes'}</h2>
          </button>
          {open && (
            <Tabs
              className="compact"
              value={tab}
              onChange={setTab}
              items={[
                { id: 'business', label: zh ? '业务备选评估' : 'Business backups' },
                { id: 'system', label: zh ? '系统推演路径' : 'System routes' },
              ]}
            />
          )}
        </div>
      </div>

      {open && updating && (
        <div className="empty" role="status">
          {zh ? '正在重新计算路线…' : 'Updating routes…'}
        </div>
      )}
      {open && !updating && businessEval && badge && (
        <div className="business-eval-banner">
          <div className="business-eval-status">
            <div className="chip-row">
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </div>
            <p className="muted">{headToHeadNote(businessEval, zh, hasModesSelected)}</p>
          </div>
          {businessEval.lane && (businessEval.bestAvailableBackup || businessEval.bestSystemRoute) && (
            <div className="business-h2h">
              <button
                type="button"
                className={`business-h2h-card${businessEval.bestAvailableBackup && active === businessEval.bestAvailableBackup.route.routeId ? ' selected' : ''}${businessEval.bestAvailableBackup && (hoveredIds?.has(businessEval.bestAvailableBackup.route.routeId) || hoveredId === businessEval.bestAvailableBackup.route.routeId) ? ' hovered' : ''}`}
                disabled={!businessEval.bestAvailableBackup}
                onClick={() =>
                  businessEval.bestAvailableBackup && select(businessEval.bestAvailableBackup.route.routeId)
                }
                onMouseEnter={() =>
                  businessEval.bestAvailableBackup &&
                  onHover?.(businessEval.bestAvailableBackup.route.routeId)
                }
                onMouseLeave={() => onHover?.(null)}
              >
                <small>
                  {zh
                    ? objective === 'cheapest'
                      ? '业务备选 · 成本最低'
                      : '业务备选 · 时效最快'
                    : 'Best available backup'}
                </small>
                {businessEval.bestAvailableBackup ? (
                  <>
                    <strong>
                      {badgeByRouteId?.get(businessEval.bestAvailableBackup.route.routeId) && (
                        <span className="route-code-badge business" style={{ marginRight: 6 }}>
                          {badgeByRouteId.get(businessEval.bestAvailableBackup.route.routeId)}
                        </span>
                      )}
                      {routeRoleLabel(businessEval.bestAvailableBackup.role, language)} ·{' '}
                      {routeModeTitle(businessEval.bestAvailableBackup.route, language)} ·{' '}
                      {businessEval.bestAvailableBackup.route.metrics.transitDays.toFixed(1)}{' '}
                      {zh ? '天' : 'd'}
                    </strong>
                    <span className="muted">
                      {formatKm(businessEval.bestAvailableBackup.route.metrics.distanceKm)} ·{' '}
                      {zh ? '成本指数' : 'Cost'}{' '}
                      {businessEval.bestAvailableBackup.route.metrics.costIndex.toFixed(2)}
                    </span>
                  </>
                ) : (
                  <strong className="muted">{zh ? '无可用业务备选' : 'None available'}</strong>
                )}
              </button>
              <button
                type="button"
                className={`business-h2h-card${businessEval.bestSystemRoute && active === businessEval.bestSystemRoute.routeId ? ' selected' : ''}${businessEval.bestSystemRoute && (hoveredIds?.has(businessEval.bestSystemRoute.routeId) || hoveredId === businessEval.bestSystemRoute.routeId) ? ' hovered' : ''}`}
                disabled={!businessEval.bestSystemRoute}
                onClick={() => businessEval.bestSystemRoute && select(businessEval.bestSystemRoute.routeId)}
                onMouseEnter={() =>
                  businessEval.bestSystemRoute && onHover?.(businessEval.bestSystemRoute.routeId)
                }
                onMouseLeave={() => onHover?.(null)}
              >
                <small>
                  {zh ? '系统推荐' : 'System pick'} · {objectiveLabel}
                </small>
                {businessEval.bestSystemRoute ? (
                  <>
                    <strong>
                      {badgeByRouteId?.get(businessEval.bestSystemRoute.routeId) && (
                        <span className="route-code-badge system" style={{ marginRight: 6 }}>
                          {badgeByRouteId.get(businessEval.bestSystemRoute.routeId)}
                        </span>
                      )}
                      {routeModeTitle(businessEval.bestSystemRoute, language)} ·{' '}
                      {businessEval.bestSystemRoute.metrics.transitDays.toFixed(1)} {zh ? '天' : 'd'}
                    </strong>
                    <span className="muted">
                      {formatKm(businessEval.bestSystemRoute.metrics.distanceKm)} · {zh ? '成本指数' : 'Cost'}{' '}
                      {businessEval.bestSystemRoute.metrics.costIndex.toFixed(2)}
                    </span>
                  </>
                ) : (
                  <strong className="muted">
                    {!hasModesSelected
                      ? zh
                        ? '未勾选运输方式'
                        : 'No modes selected'
                      : zh
                        ? '无可用系统路径'
                        : 'None available'}
                  </strong>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {open && !updating && (
        <>
          {tab === 'business' && businessEval?.lane && businessEval.totalBackups > 0 && (
            <div className="business-eval-toolbar">
              <small className="muted">
                {zh
                  ? `共 ${businessEval.totalBackups} 条业务备选路线`
                  : `${businessEval.totalBackups} business backup routes`}
              </small>
            </div>
          )}

          <div className="route-table-scroll">
            {tab === 'business' ? (
              businessEval?.lane && businessRows.length > 0 ? (
                <table className="route-compare-table">
                  <thead>
                    <tr>
                      <th>{zh ? '业务路线' : 'Business route'}</th>
                      <th>{zh ? '路径与资源' : 'Availability'}</th>
                      <th>{zh ? '业务路线指标' : 'Business metrics'}</th>
                      <th>{zh ? '系统推荐对照 (vs 业务)' : 'System comparison (vs business)'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {businessRows.map((item) => {
                      const isSelected = active === item.route.routeId
                      const isHovered = Boolean(
                        hoveredIds?.has(item.route.routeId) || hoveredId === item.route.routeId,
                      )
                      const rr = item.resourceReadiness
                      const sys = item.systemComparisonRoute
                      const bizBadge = badgeByRouteId?.get(item.route.routeId)
                      const sysBadge = sys ? badgeByRouteId?.get(sys.routeId) : undefined
                      return (
                        <tr
                          key={item.path.id}
                          className={`${isSelected ? 'selected ' : ''}${isHovered ? 'hovered ' : ''}${item.availability === 'blocked' ? 'business-row-blocked' : ''}`}
                          onClick={() => select(item.route.routeId)}
                          onMouseEnter={() => onHover?.(item.route.routeId)}
                          onMouseLeave={() => onHover?.(null)}
                        >
                          <td>
                            <div className="chip-row" style={{ marginBottom: 3 }}>
                              {bizBadge && (
                                <span
                                  className={`route-code-badge ${item.availability === 'blocked' ? 'business-blocked' : 'business'}`}
                                >
                                  {bizBadge}
                                </span>
                              )}
                              {pairedId === item.route.routeId && <Badge tone="plain">对照</Badge>}
                              <Badge tone="plain">{routeRoleLabel(item.role, language)}</Badge>
                              <button
                                type="button"
                                className="text-button compare-row-action"
                                aria-pressed={isSelected}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  select(item.route.routeId)
                                }}
                              >
                                {routeModeTitle(item.route, language)}
                                <ArrowUpRight size={12} />
                              </button>
                            </div>
                            <small className="business-stop-chain">{item.stopChain}</small>
                            <small>
                              {zh
                                ? `清关 ${rr.filledCustoms}/${rr.totalGateways} · 运力 ${rr.filledSegments}/${rr.totalSegments}`
                                : `Customs ${rr.filledCustoms}/${rr.totalGateways} · Capacity ${rr.filledSegments}/${rr.totalSegments}`}
                            </small>
                          </td>
                          <td className="route-readiness">
                            <div className="chip-row" style={{ marginBottom: 3 }}>
                              <Badge tone={item.availability === 'available' ? 'good' : 'critical'}>
                                {item.availability === 'available'
                                  ? zh
                                    ? '路径未受阻'
                                    : 'Available'
                                  : zh
                                    ? '路径受阻'
                                    : 'Blocked'}
                              </Badge>
                              {item.matchedSystemRouteId && (
                                <Badge tone="violet">{zh ? '与系统路线节点一致' : 'Matches system'}</Badge>
                              )}
                            </div>
                            {item.availability === 'blocked' ? (
                              <small className="business-blocker-list">
                                {zh ? '受阻：' : 'Blocked by: '}
                                {item.blockedBy.map((b) => b.label).join('、')}
                              </small>
                            ) : (
                              resourcesPending(rr) && <small>{zh ? '资源待落实' : 'Resources pending'}</small>
                            )}
                          </td>
                          <td>{metrics(item.route)}</td>
                          <td>
                            {sys ? (
                              (() => {
                                const showDelta = item.availability === 'available'
                                const dayDelta = showDelta
                                  ? formatSystemDayDelta(item.deltaDaysVsSystem, zh)
                                  : null
                                const kmDelta = showDelta
                                  ? formatSystemKmDelta(item.deltaKmVsSystem)
                                  : null
                                const costDelta = showDelta
                                  ? formatSystemCostDelta(sys, item.route)
                                  : null
                                return (
                                  <div className="system-compare-cell">
                                    <button
                                      type="button"
                                      className={`text-button compare-row-action system-link${hoveredId === sys.routeId ? ' hovered' : ''}`}
                                      aria-pressed={active === sys.routeId}
                                      onMouseEnter={() => onHover?.(sys.routeId)}
                                      onMouseLeave={(event) => {
                                        const row = event.currentTarget.closest('tr')
                                        onHover?.(
                                          event.relatedTarget instanceof Node &&
                                            row?.contains(event.relatedTarget)
                                            ? item.route.routeId
                                            : null,
                                        )
                                      }}
                                      onClick={(event) => {
                                        event.stopPropagation()
                                        select(sys.routeId)
                                      }}
                                    >
                                      {sysBadge && (
                                        <span className="route-code-badge system" style={{ marginRight: 4 }}>
                                          {sysBadge}
                                        </span>
                                      )}
                                      {pairedId === sys.routeId && isSelected && <Badge tone="plain">对照</Badge>}
                                      {routeModeTitle(sys, language)}
                                      <ArrowUpRight size={12} />
                                    </button>
                                    <div className="system-compare-metrics">
                                      <div className="system-compare-metric">
                                        <span>
                                          {sys.metrics.transitDays.toFixed(1)} {zh ? '天' : 'd'}
                                        </span>
                                        {dayDelta && (
                                          <small className={`metric-delta ${dayDelta.tone}`}>{dayDelta.text}</small>
                                        )}
                                      </div>
                                      <div className="system-compare-metric">
                                        <span>{formatKm(sys.metrics.distanceKm)}</span>
                                        {kmDelta && (
                                          <small className={`metric-delta ${kmDelta.tone}`}>{kmDelta.text}</small>
                                        )}
                                      </div>
                                      <div className="system-compare-metric">
                                        <span>{sys.metrics.costIndex.toFixed(2)}</span>
                                        {costDelta && (
                                          <small className={`metric-delta ${costDelta.tone}`}>{costDelta.text}</small>
                                        )}
                                      </div>
                                    </div>
                                    {item.availability === 'blocked' && (
                                      <small>{zh ? '业务受阻，可参考此方案' : 'Business blocked; system viable'}</small>
                                    )}
                                    {item.systemComparisonScope === 'overall' && (
                                      <small>
                                        {zh
                                          ? `未返回同类运输链，对比推荐的${routeModeTitle(sys, language)}`
                                          : `Same mode unavailable; vs best ${routeModeTitle(sys, language)}`}
                                      </small>
                                    )}
                                  </div>
                                )
                              })()
                            ) : (
                              <span className="muted">
                                {item.availability === 'blocked'
                                  ? !hasModesSelected
                                    ? zh
                                      ? '业务受阻，勾选方式后对比'
                                      : 'Business blocked; select modes to compare'
                                    : zh
                                      ? '业务受阻，暂无系统替代'
                                      : 'Business blocked; no system route'
                                  : !hasModesSelected
                                    ? zh
                                      ? '勾选左侧方式后对比'
                                      : 'Select modes to compare'
                                    : zh
                                      ? '暂无系统对照'
                                      : 'No system comparison'}
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="route-empty muted">
                  {!businessEval?.lane
                    ? zh
                      ? '当前起终点未匹配到业务配置线路，可切换至「系统推演路径」查看算法推荐结果。'
                      : 'No business lane matches this origin and destination.'
                    : zh
                      ? '当前条件下无匹配的业务备选路线，可切换至「系统推演路径」查看算法推荐结果。'
                      : 'No business backup routes are configured for this lane.'}
                </p>
              )
            ) : !hasModesSelected ? (
              <p className="route-empty muted">
                {zh
                  ? '请先在左侧勾选运输方式以生成多式联运系统推演结果。'
                  : 'Select transport modes on the left to generate system route recommendations.'}
              </p>
            ) : !systemRoutes.length ? (
              <p className="route-empty muted">
                {zh
                  ? '当前避让条件下没有可用系统推演路径。'
                  : 'No viable system routes match the current avoidance settings.'}
              </p>
            ) : (
              <table className="route-compare-table">
                <thead>
                  <tr>
                    <th>{zh ? '路径' : 'Route'}</th>
                    <th>{zh ? '方式' : 'Mode'}</th>
                    <th>{zh ? '总里程与时效' : 'Distance and time'}</th>
                    <th>{zh ? '对比最优业务备选' : 'vs best business backup'}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...systemRoutes]
                    .sort((a, b) => compareMetrics(a, b, objective))
                    .map((route) => {
                      const matchedBiz = businessEval?.matchedBusinessBySystemRouteId.get(route.routeId)
                      const sysBadge = badgeByRouteId?.get(route.routeId)
                      const isHovered = Boolean(hoveredIds?.has(route.routeId) || hoveredId === route.routeId)
                      return (
                        <tr
                          key={route.routeId}
                          className={`${active === route.routeId ? 'selected ' : ''}${isHovered ? 'hovered' : ''}`}
                          onClick={() => select(route.routeId)}
                          onMouseEnter={() => onHover?.(route.routeId)}
                          onMouseLeave={() => onHover?.(null)}
                        >
                          <td>
                            <button
                              type="button"
                              className="text-button compare-row-action"
                              aria-pressed={active === route.routeId}
                              onClick={(event) => {
                                event.stopPropagation()
                                select(route.routeId)
                              }}
                            >
                              {sysBadge && (
                                <span className="route-code-badge system" style={{ marginRight: 4 }}>
                                  {sysBadge}
                                </span>
                              )}
                              {routeTitle(route)[language]}
                              <ArrowUpRight size={12} />
                            </button>
                            {pairedId === route.routeId && <Badge tone="plain">对照</Badge>}
                            <small title={route.nodeSequence.join(' → ')}>
                              {route.nodeSequence
                                .map((id) => routeNodeLabel(route, id, language))
                                .join(' → ')}
                            </small>
                            {matchedBiz && (
                              <div style={{ marginTop: 3 }}>
                                <Badge tone="violet">{zh ? '匹配业务备选' : 'Matches business backup'}</Badge>
                              </div>
                            )}
                          </td>
                          <td>
                            <Badge tone="guarded">{routeModeTitle(route, language)}</Badge>
                          </td>
                          <td>{metrics(route)}</td>
                          <td>
                            <span className="business-compare-delta">
                              {compareAgainstBestBackup(route, businessEval?.bestAvailableBackup, zh)}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  )
}
