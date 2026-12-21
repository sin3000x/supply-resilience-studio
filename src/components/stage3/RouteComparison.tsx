import { RouteCalculation } from './RouteCalculation'
import { useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-react'
import {
  buildCompareModel,
  formatCostMultiplier,
  formatDeltaDays,
  formatDeltaKm,
  formatKm,
} from '../../map/compare-model'
import { modeTitle, routeModeTitle } from '../../map/mode-labels'
import type { CompareLayer, CompareRole, CompareRoute } from '../../map/types'
import type { Language } from '../../types'
import { routeTitle } from '../../services/routeDecisions'
import { Badge, Tabs } from '../ui'

export const roleLabel = (role: CompareRole, language: Language) =>
  ({
    'baseline-affected': ['受阻基线', 'Disrupted baseline'],
    baseline: ['基线', 'Baseline'],
    detour: ['绕行', 'Detour'],
    'land-sub': ['陆路替代', 'Land alternative'],
    via: ['指定中转', 'Via stops'],
    unchanged: ['未受影响', 'Unaffected'],
  })[role][language === 'zh' ? 0 : 1]

type Model = ReturnType<typeof buildCompareModel>
function summaryLabel(summary: Model['modeSummaries'][number], zh: boolean) {
  if (zh) return summary.statusLabel
  return (
    (
      {
        via: 'Via stops',
        'no-avoid': 'No disruption',
        cutoff: 'Cut off',
        detour: 'Detour available',
        partial: `Partially affected (${summary.affectedCount}/${summary.baselineCount})`,
        'land-sub': 'Land alternative',
        unchanged: 'Unaffected',
      } as Record<string, string>
    )[summary.status] ?? summary.status
  )
}

export function RouteComparison({
  model,
  language,
  layer,
  setLayer,
  active,
  select,
}: {
  model: Model
  language: Language
  layer: CompareLayer
  setLayer: (layer: CompareLayer) => void
  active?: string
  select: (id: string) => void
}) {
  const zh = language === 'zh'
  const [open, setOpen] = useState(true)
  const [tab, setTab] = useState<'summary' | 'detail'>('summary')
  const shown = model.getRoutes(layer)
  const metrics = (route: CompareRoute | null) =>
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
  return (
    <section className="route-comparison surface">
      <div className="section-head">
        <div className="section-title">
          <button className="text-button compare-title" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
            <h2>{zh ? '基线 vs 绕行对比' : 'Baseline vs detour'}</h2>
          </button>
          {open && (
            <Tabs
              className="compact"
              value={tab}
              onChange={setTab}
              items={[
                { id: 'summary', label: zh ? '方式汇总' : 'Mode summary' },
                { id: 'detail', label: zh ? '路径明细' : 'Route details' },
              ]}
            />
          )}
        </div>
        <Tabs
          className="compact"
          value={layer}
          onChange={setLayer}
          items={[
            { id: 'both', label: zh ? '基线 + 绕行' : 'Baseline + detour' },
            { id: 'detour', label: zh ? '仅绕行' : 'Detour only' },
            { id: 'baseline', label: zh ? '仅基线' : 'Baseline only' },
          ]}
        />
      </div>
      {open && (
        <>
          <div className="route-table-scroll">
            {tab === 'summary' ? (
              <table className="route-compare-table">
                <thead>
                  <tr>
                    <th>{zh ? '方式' : 'Mode'}</th>
                    <th>{zh ? '影响' : 'Impact'}</th>
                    <th>{zh ? '基线' : 'Baseline'}</th>
                    <th>{zh ? '绕行' : 'Detour'}</th>
                    <th
                      title={
                        zh ? '成本变化为绕行与基线的成本指数之比' : 'Cost relative to baseline ocean (1.00)'
                      }
                    >
                      {zh ? '变化 · 时效 / 里程 / 成本指数' : 'Change · time / distance / cost index'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {model.modeSummaries.map((row) => {
                    const routeId =
                      layer === 'baseline' ? row.pairBaselineId : (row.pairDisruptedId ?? row.pairBaselineId)
                    const visibleId =
                      routeId && shown.some((route) => route.routeId === routeId) ? routeId : undefined
                    const selected = Boolean(
                      active && (active === row.pairBaselineId || active === row.pairDisruptedId),
                    )
                    return (
                      <tr
                        key={row.key}
                        className={selected ? 'selected' : ''}
                        onClick={() => visibleId && select(visibleId)}
                      >
                        <td>
                          <button
                            className="text-button compare-row-action"
                            aria-pressed={selected}
                            disabled={!visibleId}
                            onClick={(event) => {
                              event.stopPropagation()
                              if (visibleId) select(visibleId)
                            }}
                          >
                            {row.bestDisrupted?.compareRole === 'via'
                              ? routeModeTitle(row.bestDisrupted, language)
                              : modeTitle(row.mode as CompareRoute['mode'], language)}
                            {row.status === 'via' && (zh ? ' · 中转' : ' · via')}
                            <ArrowUpRight size={12} />
                          </button>
                        </td>
                        <td>
                          <Badge
                            tone={
                              row.statusTone === 'danger'
                                ? 'critical'
                                : row.statusTone.includes('warning')
                                  ? 'high'
                                  : row.statusTone === 'success'
                                    ? 'good'
                                    : 'plain'
                            }
                          >
                            {summaryLabel(row, zh)}
                          </Badge>
                        </td>
                        <td>{metrics(row.bestBaseline)}</td>
                        <td>{metrics(row.bestDisrupted)}</td>
                        <td>
                          {formatDeltaDays(row.deltaDays, language)} / {formatDeltaKm(row.deltaKm)} /{' '}
                          {formatCostMultiplier(row.costMultiplier)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <table className="route-compare-table">
                <thead>
                  <tr>
                    <th>{zh ? '路径' : 'Route'}</th>
                    <th>{zh ? '类型' : 'Role'}</th>
                    <th>{zh ? '总里程与时效' : 'Distance and time'}</th>
                    <th>{zh ? '成本变化' : 'Cost change'}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((route) => (
                    <tr
                      key={route.routeId}
                      className={active === route.routeId ? 'selected' : ''}
                      onClick={() => select(route.routeId)}
                    >
                      <td>
                        <button
                          className="text-button compare-row-action"
                          aria-pressed={active === route.routeId}
                          onClick={(event) => {
                            event.stopPropagation()
                            select(route.routeId)
                          }}
                        >
                          {routeTitle(route)[language]}
                          <ArrowUpRight size={12} />
                        </button>
                        <small>{route.nodeSequence.join(' → ')}</small>
                      </td>
                      <td>
                        <Badge tone={route.isAffected ? 'critical' : 'guarded'}>
                          {roleLabel(route.compareRole, language)}
                        </Badge>
                      </td>
                      <td>{metrics(route)}</td>
                      <td>{formatCostMultiplier(route.costMultiplier)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {!shown.length && (
            <p className="route-empty muted">{zh ? '此图层没有可用路径。' : 'No routes in this layer.'}</p>
          )}
        </>
      )}
    </section>
  )
}
