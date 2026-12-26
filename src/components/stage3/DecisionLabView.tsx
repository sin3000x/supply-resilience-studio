import { useRiskSelection } from '../../hooks/useRiskSelection'
import { useMemo, useState } from 'react'
import {
  ArrowDownToLine,
  Box,
  CircleDollarSign,
  Clock,
  FileText,
  MapPin,
  Network,
  Route,
  Shield,
} from 'lucide-react'
import { anchors, computeResilience, strategies, warehouses } from '../../services/scenarioCatalog'
import { formatWindowLabel } from '../../services/riskIntelligenceService'
import { multimodalDataService, useMapResource, useRouteParamOverrides } from '../../services/multimodalDataService'
import { activeBranch } from '../../services/simulationContext'
import { nodeScenarioBaseline } from '../../services/nodeScenarioBaseline'
import { decisionSignature, routeTitle } from '../../services/routeDecisions'
import { recheckBusinessRoute } from '../../services/businessBackupEvaluation'
import { anchorGraphNode } from '../../services/laneRoutes'
import { pair, translator } from '../../i18n'
import { formatKm, routeSignature } from '../../map/compare-model'
import type { AirspaceGeometry, CompareRoute, GraphLink, GraphNode, RouteQuery } from '../../map/types'
import type { AppState, Coordinates, Language, ReferenceLane } from '../../types'
import { Badge, Metric, Modal, Tabs, Toggle } from '../ui'
import { MultimodalMapCanvas, type MapOverlay } from '../MultimodalMapCanvas'
import { RouteLab } from './RouteLab'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const compactMoney = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})
function point(id: string): Coordinates {
  const anchor = anchors[id]
  if (anchor?.lon == null || anchor.lat == null) throw new Error(`Missing warehouse coordinates for ${id}`)
  return [anchor.lon, anchor.lat]
}
const emptyGraphNodes: GraphNode[] = []
const emptyAirspaces: AirspaceGeometry[] = []
const fetchAirspaces = () => multimodalDataService.layer('airspace')
const sameAvoidance = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id))

async function recheckRoute(
  query: RouteQuery,
  option: CompareRoute,
  avoid: string[],
  lanes: ReferenceLane[],
  nodes: GraphNode[],
  spaces: AirspaceGeometry[],
  language: Language,
) {
  if (option.businessMeta || option.catalogPathId) {
    return recheckBusinessRoute(option, lanes, nodes, avoid, spaces, language)
  }
  const comparison = await multimodalDataService.compare({ ...query, avoid }).catch(() => undefined)
  if (!comparison) return 'unconfirmed'
  const candidates = query.via.length
    ? (comparison.viaRoutes ?? [])
    : [...comparison.alternatives, ...comparison.landSubstitutions]
  const signature = decisionSignature(option)
  if (candidates.some((route) => routeSignature(route) === signature)) return 'available'
  return comparison.affected.some((route) => routeSignature(route) === signature) ? 'affected' : 'unconfirmed'
}

export function DecisionLabView({
  state,
  setView,
  setLane,
  setRouteSelection,
  toggleAvoid,
  adopt,
  toggleStrategy,
}: {
  state: AppState
  setView: (view: AppState['decisionView']) => void
  setLane: (id: string) => void
  setRouteSelection: (changes: Partial<AppState['routeSelection']>) => void
  toggleAvoid: (id: string) => void
  adopt: (query: RouteQuery, option: CompareRoute) => void
  toggleStrategy: (id: string) => void
}) {
  const lang = state.language
  const t = translator(lang)
  const view = state.decisionView
  const [briefOpen, setBriefOpen] = useState(false)
  const branch = activeBranch(state.simulation, state.branchId)
  const planningBaseline = nodeScenarioBaseline(branch)
  const result = computeResilience(state.strategies, planningBaseline.dos, planningBaseline.delay)
  const planningBasis = branch
    ? pair(
        '试算取延误区间中点。仓网水位按常态库存、预警（安全线 +2 天）和红线（安全线）映射为 DOS。',
        'Planning uses the midpoint of the delay range. Days of stock use baseline stock, safety stock +2 days for warnings, and safety stock for redlines.',
      )
    : pair('当前使用常态库存与时效基线。', 'Planning uses normal stock and no disruption delay.')
  const overrides = useRouteParamOverrides()
  const graphNodes = useMapResource(multimodalDataService.nodes)
  const airspaces = useMapResource(fetchAirspaces)
  const entries = useMemo(() => Object.entries(state.adoptedRoutes), [state.adoptedRoutes])
  const avoid = state.avoidedAnchors
  const loadChecks = useMemo(
    () =>
      entries.some(([, decision]) => !sameAvoidance(decision.query.avoid, avoid))
        ? async () =>
            new Map(
              await Promise.all(
                entries.map(
                  async ([lane, { query, option }]) =>
                    [
                      lane,
                      sameAvoidance(query.avoid, avoid)
                        ? 'available'
                        : await recheckRoute(
                            query,
                            option,
                            avoid,
                            state.lanes,
                            graphNodes?.data ?? emptyGraphNodes,
                            airspaces?.data ?? emptyAirspaces,
                            lang,
                          ),
                    ] as const,
                ),
              ),
            )
        : undefined,
    [entries, avoid, overrides, state.lanes, graphNodes?.data, airspaces?.data, lang],
  )
  const checks = useMapResource(loadChecks)
  const allAdopted = entries.map(([lane, decision]) => ({
    lane,
    ...decision,
    status: sameAvoidance(decision.query.avoid, avoid)
      ? 'available'
      : (checks?.data?.get(lane) ?? 'checking'),
  }))
  const checkingRoutes = allAdopted.some((route) => route.status === 'checking')
  const { selectedEvents } = useRiskSelection(state)
  const exportPackage = () => {
    const payload = {
      scenario: t('scenario'),
      asOf: state.feedWindow.end,
      units: { currency: 'USD' },
      selectedEvents: state.selectedEventIds,
      branch,
      planningBaseline,
      avoidedAnchors: state.avoidedAnchors,
      routes: allAdopted,
      strategies: strategies.filter((strategy) => state.strategies.includes(strategy.id)),
      resilience: result,
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'resilflow-decision-package.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setBriefOpen(true)
  }
  const coverageLinks = useMemo(
    () =>
      strategies
        .filter((strategy) => state.strategies.includes(strategy.id))
        .flatMap((strategy) =>
          Object.keys(strategy.coverage).map((anchor): GraphLink => ({
            mode: 'local',
            from: strategy.anchor,
            to: anchor,
            coords: [point(strategy.anchor), point(anchor)],
            corridor: strategy.title[lang],
          })),
        ),
    [state.strategies, lang],
  )
  const nodeMarkers: MapOverlay[] = [
    ...warehouses.map((w): MapOverlay => ({
      id: w.id,
      point: point(w.anchor),
      offset: w.anchor === 'city:AEDXB' ? [-16, -12] : undefined,
      label: anchors[w.anchor].name[lang],
      node: anchorGraphNode(anchors[w.anchor]),
      kind: 'warehouse',
      tone:
        result.after[w.id] <= w.safetyStock
          ? 'critical'
          : result.after[w.id] < w.safetyStock + 4
            ? 'high'
            : 'good',
      content: (
        <>
          <p>
            {t('inventory')}{' '}
            <strong className="code">
              {result.before[w.id]} → {result.after[w.id]} DOS
            </strong>
          </p>
          <p>
            {t('safety')} {w.safetyStock} DOS · {t('exposure')} {w.exposure}%
          </p>
        </>
      ),
    })),
    ...strategies.map((strategy): MapOverlay => ({
      id: strategy.id,
      point: point(strategy.anchor),
      label: strategy.title[lang],
      node: anchorGraphNode(anchors[strategy.anchor]),
      kind: 'candidate',
      tone: 'good',
      selected: state.strategies.includes(strategy.id),
      content: (
        <>
          <p>{strategy.description[lang]}</p>
          <button className="button" onClick={() => toggleStrategy(strategy.id)}>
            {t(state.strategies.includes(strategy.id) ? 'deselect' : 'select')}
          </button>
        </>
      ),
    })),
  ]
  const resilienceMetrics = (
    <div className="resilience-metrics">
      <Metric
        label={t('resilience')}
        value={`${result.score} → ${result.afterScore}`}
        tone="good"
        icon={<Shield size={16} />}
      />
      <Metric
        label={t('delayReduction')}
        value={`${result.delay}${t('days')}`}
        tone="plain"
        icon={<Clock size={16} />}
      />
      <Metric label={t('stockout')} value={`${result.stockout}%`} tone="plain" icon={<Box size={16} />} />
      <Metric label={t('sla')} value={`${result.sla}% → ${result.afterSla}%`} tone="plain" />
      <Metric
        label={t('roi')}
        value={`${result.roi}%`}
        tone={result.roi < 0 ? 'critical' : 'good'}
        icon={<CircleDollarSign size={16} />}
      />
      <Metric
        label={t('payback')}
        value={result.payback === null ? '–' : `${result.payback}${t('months')}`}
      />
    </div>
  )
  return (
    <div className="stage-view">
      <div className="page-heading">
        <div>
          <div className="chip-row">
            <h1>{t('stage3')}</h1>
            <Badge tone="violet">{t('playground')}</Badge>
          </div>
          <p className="muted" style={{ marginTop: 4 }}>{t('playgroundSubtitle')}</p>
        </div>
        <button className="button" onClick={() => setBriefOpen(true)}>
          <FileText size={15} />
          {t('brief')}
        </button>
      </div>
      <Tabs
        className="decision-tabs"
        value={view}
        onChange={setView}
        items={[
          {
            id: 'routes',
            label: (
              <>
                <Route size={15} />
                {t('routeLab')}
              </>
            ),
          },
          {
            id: 'nodes',
            label: (
              <>
                <Network size={15} />
                {t('nodeLab')}
              </>
            ),
          },
        ]}
      />
      {view === 'routes' && (
        <RouteLab
          state={state}
          setLane={setLane}
          setRouteSelection={setRouteSelection}
          toggleAvoid={toggleAvoid}
          adopt={adopt}
        />
      )}
      {view === 'nodes' && (
        <div className="node-lab-layout">
          <div className="decision-main">
            <div className="surface map-card">
              <div className="section-head">
                <div className="section-title">
                  <MapPin size={16} className="section-head-icon" />
                  <h2>{t('resilienceMap')}</h2>
                </div>
                <Badge tone="good">
                  {state.strategies.length} / {strategies.length}
                </Badge>
              </div>
              <MultimodalMapCanvas
                language={lang}
                markers={nodeMarkers}
                links={{ land: coverageLinks }}
                height={343}
              >
                <div className="map-legend">
                  <span>
                    <i className="legend-dot good" />
                    {t('currentWarehouses')}
                  </span>
                  <span>
                    <i className="legend-diamond" />
                    {t('candidate')}
                  </span>
                </div>
              </MultimodalMapCanvas>
            </div>
            <section className="surface dos-card">
              <div className="section-head">
                <h2 title={planningBasis[lang]}>{t('warehouseWater')}</h2>
                <div className="chip-row">
                  <Badge>{t('baseline')}</Badge>
                  <Badge tone="good">{t('whatIf')}</Badge>
                </div>
              </div>
              <div className="dos-chart">
                {warehouses.map((w) => (
                  <div className="dos-row" key={w.id}>
                    <strong>{anchors[w.anchor].name[lang]}</strong>
                    <div className="dos-bars">
                      <i style={{ width: `${(result.before[w.id] / 36) * 100}%` }} />
                      <i style={{ width: `${Math.min(100, (result.after[w.id] / 36) * 100)}%` }} />
                    </div>
                    <span className="code">
                      {result.before[w.id]} → {result.after[w.id]} <small>DOS</small>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
          <aside className="node-work">
            <section className="surface">
              <div className="section-head">
                <h2>{t('whatIf')}</h2>
                <Badge tone="good">
                  {state.strategies.length} {t('active')}
                </Badge>
              </div>
              <div className="strategy-list">
                {strategies.map((strategy) => (
                  <article
                    key={strategy.id}
                    className={state.strategies.includes(strategy.id) ? 'selected' : ''}
                  >
                    <div>
                      <strong>{strategy.title[lang]}</strong>
                      <Toggle
                        label={strategy.title[lang]}
                        checked={state.strategies.includes(strategy.id)}
                        onChange={() => toggleStrategy(strategy.id)}
                      />
                    </div>
                    <small className="code">
                      {compactMoney.format(strategy.quarterlyCost)} / Q
                    </small>
                    <p>{strategy.description[lang]}</p>
                  </article>
                ))}
              </div>
            </section>
            <section className="surface resilience-card">
              <div className="section-head">
                <h2>{t('beforeAfter')}</h2>
              </div>
              {resilienceMetrics}
              <button className="button primary" onClick={exportPackage} disabled={checkingRoutes}>
                <ArrowDownToLine size={16} />
                {t('export')}
              </button>
            </section>
          </aside>
        </div>
      )}
      {briefOpen && (
        <Modal title={t('brief')} t={t} close={() => setBriefOpen(false)}>
          <div className="printable">
            <p className="muted">
              {t('scenario')} · {formatWindowLabel(state.feedWindow)}
            </p>
            <p className="muted">{planningBasis[lang]}</p>
            <h3>{pair('情景与风险摘要', 'Scenario & risk summary')[lang]}</h3>
            <div className="chip-row">
              {selectedEvents.length ? (
                selectedEvents.map((event) => (
                  <Badge key={event.id} tone="high">
                    {event.title[lang]}
                  </Badge>
                ))
              ) : (
                <span className="muted">
                  {
                    pair('未勾选特定风险事件（使用常规基线）', 'No specific risk events selected (baseline)')[
                      lang
                    ]
                  }
                </span>
              )}
            </div>
            {branch && <p className="muted">{branch.summary[lang]}</p>}
            {resilienceMetrics}
            <h3>{t('routes')}</h3>
            {allAdopted.length ? (
              <div className="report-list">
                {allAdopted.map(({ lane, option, status }) => (
                  <div key={lane}>
                    <div>
                      <strong className="code">{lane}</strong>
                      <small>{routeTitle(option)[lang]}</small>
                    </div>
                    {status === 'available' ? (
                      <Badge tone="good">{formatKm(option.metrics.distanceKm)}</Badge>
                    ) : (
                      <Badge tone={status === 'affected' ? 'critical' : 'guarded'}>
                        {status === 'affected'
                          ? t('blocked')
                          : status === 'checking'
                            ? pair('正在复核', 'Checking')[lang]
                            : pair('当前条件下未确认', 'Unconfirmed under current settings')[lang]}
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">
                {
                  pair(
                    '暂未采纳替代线路，可在「路径推演」中选择方案并点击「采纳方案」。',
                    'No alternative routes adopted yet. Select a route in Multimodal routes and click Adopt route.',
                  )[lang]
                }
              </p>
            )}
            <h3>{t('whatIf')}</h3>
            {state.strategies.length ? (
              <div className="report-list">
                {strategies
                  .filter((strategy) => state.strategies.includes(strategy.id))
                  .map((strategy) => (
                    <div key={strategy.id}>
                      <div>
                        <strong>{strategy.title[lang]}</strong>
                        <small>{strategy.description[lang]}</small>
                      </div>
                      <Badge tone="good">+{strategy.resilience}</Badge>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="muted">
                {
                  pair(
                    '暂未开启节点试算策略，可在「节点推演」中开启节点策略开关。',
                    'No what-if node strategies enabled yet. Toggle strategies in Node planning.',
                  )[lang]
                }
              </p>
            )}
            <p>
              {t('roi')} · <strong className="code">{money.format(result.quarterlyNet)} / Q</strong>
            </p>
          </div>
          {view === 'routes' && (
            <button className="button primary" onClick={exportPackage} disabled={checkingRoutes}>
              <ArrowDownToLine size={16} />
              {t('export')}
            </button>
          )}
        </Modal>
      )}
    </div>
  )
}
