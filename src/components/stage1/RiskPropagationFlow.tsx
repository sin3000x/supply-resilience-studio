import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Box,
  Clock,
  GitFork,
  Layers,
  Network,
  Route,
  Warehouse,
} from 'lucide-react'
import { pair as p, translator } from '../../i18n'
import {
  activeBranch,
  entityTypeLabels,
  formatDelay,
  inventoryLabels,
  pressureLabels,
} from '../../services/simulationContext'
import {
  buildRiskPropagation,
  traceConnectedChain,
  type PropagationLink,
} from '../../services/riskPropagation'
import type { AppState, InventoryLevel } from '../../types'
import { Badge, Tabs } from '../ui'
import { OntologyNetwork } from '../stage2/OntologyNetwork'

type ColumnKey = 'event' | 'lane' | 'mid' | 'outcome'
type FocusTarget = { column: ColumnKey; id: string }

interface DrawnCurve {
  key: string
  d: string
  tone: PropagationLink['tone']
  highlighted: boolean
  dimmed: boolean
}

const inventoryTones: Record<InventoryLevel | 'exposed', string> = {
  healthy: 'good',
  warning: 'high',
  redline: 'critical',
  exposed: 'guarded',
}

const MAX_VISIBLE = 6

export function RiskPropagationFlow({
  state,
  hoveredEventId,
  hoveredLaneId,
  onHoverEvent,
  onHoverLane,
  onOptimizeLane,
  onOpenSimulation,
  onOpenDecisionLab,
}: {
  state: AppState
  hoveredEventId: string | null
  hoveredLaneId: string | null
  onHoverEvent: (id: string | null) => void
  onHoverLane: (id: string | null) => void
  onOptimizeLane: (laneId: string) => void
  onOpenSimulation: () => void
  onOpenDecisionLab: () => void
}) {
  const lang = state.language
  const zh = lang === 'zh'
  const t = translator(lang)
  const [viewMode, setViewMode] = useState<'flow' | '3d'>('flow')
  const [pinned, setPinned] = useState<FocusTarget | null>(null)
  const [hoveredNode, setHoveredNode] = useState<FocusTarget | null>(null)
  const [showAllLanes, setShowAllLanes] = useState(false)
  const [showAllMid, setShowAllMid] = useState(false)
  const [showAllOutcomes, setShowAllOutcomes] = useState(false)
  const [curves, setCurves] = useState<DrawnCurve[]>([])
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 })

  const boardRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map())

  const selectedEvents = useMemo(
    () => state.events.filter(event => state.selectedEventIds.includes(event.id)),
    [state.events, state.selectedEventIds],
  )
  const branch = activeBranch(state.simulation, state.branchId)

  const model = useMemo(
    () =>
      buildRiskPropagation(
        selectedEvents,
        state.lanes,
        state.ontology,
        branch,
        lang,
        state.simulationStatus === 'loading',
      ),
    [selectedEvents, state.lanes, state.ontology, branch, lang, state.simulationStatus],
  )

  // Sync external hover from map or event list (memoized so chain/useLayoutEffect do not loop)
  const effectiveFocus: FocusTarget | null = useMemo(() => {
    if (hoveredNode) return hoveredNode
    if (pinned) return pinned
    if (hoveredLaneId && model.lanes.some(l => l.id === hoveredLaneId)) {
      return { column: 'lane', id: hoveredLaneId }
    }
    if (hoveredEventId && model.events.some(e => e.id === hoveredEventId)) {
      return { column: 'event', id: hoveredEventId }
    }
    return null
  }, [hoveredNode, pinned, hoveredLaneId, hoveredEventId, model.lanes, model.events])

  const chain = useMemo(() => traceConnectedChain(model, effectiveFocus), [model, effectiveFocus])

  // Clear stale pinned item when selection changes
  useEffect(() => {
    if (!pinned) return
    const exists =
      (pinned.column === 'event' && model.events.some(item => item.id === pinned.id)) ||
      (pinned.column === 'lane' && model.lanes.some(item => item.id === pinned.id)) ||
      (pinned.column === 'mid' && model.midNodes.some(item => item.id === pinned.id)) ||
      (pinned.column === 'outcome' && model.outcomes.some(item => item.id === pinned.id))
    if (!exists) setPinned(null)
  }, [model, pinned])

  const visibleLanes = showAllLanes ? model.lanes : model.lanes.slice(0, MAX_VISIBLE)
  const visibleMids = showAllMid ? model.midNodes : model.midNodes.slice(0, MAX_VISIBLE)
  const visibleOutcomes = showAllOutcomes ? model.outcomes : model.outcomes.slice(0, MAX_VISIBLE)

  const registerRef = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) itemRefs.current.set(key, el)
      else itemRefs.current.delete(key)
    },
    [],
  )

  const recomputeCurves = useCallback(() => {
    const board = boardRef.current
    if (!board || viewMode !== 'flow') {
      setCurves(prev => (prev.length === 0 ? prev : []))
      return
    }
    const boardRect = board.getBoundingClientRect()
    setSvgSize(prev =>
      prev.width === boardRect.width && prev.height === boardRect.height
        ? prev
        : { width: boardRect.width, height: boardRect.height },
    )

    const nextCurves: DrawnCurve[] = []
    const addLinks = (
      links: PropagationLink[],
      fromPrefix: string,
      toPrefix: string,
      activeSet: Set<string> | undefined,
    ) => {
      for (const link of links) {
        const fromEl = itemRefs.current.get(`${fromPrefix}:${link.from}`)
        const toEl = itemRefs.current.get(`${toPrefix}:${link.to}`)
        if (!fromEl || !toEl) continue
        const fromRect = fromEl.getBoundingClientRect()
        const toRect = toEl.getBoundingClientRect()
        const x1 = fromRect.right - boardRect.left
        const y1 = fromRect.top + fromRect.height / 2 - boardRect.top
        const x2 = toRect.left - boardRect.left
        const y2 = toRect.top + toRect.height / 2 - boardRect.top
        const dx = Math.max(24, (x2 - x1) * 0.48)
        const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
        const linkKey = `${link.from}->${link.to}`
        const highlighted = Boolean(activeSet?.has(linkKey))
        const dimmed = Boolean(chain && !highlighted)
        nextCurves.push({
          key: `${fromPrefix}:${linkKey}`,
          d,
          tone: link.tone,
          highlighted,
          dimmed,
        })
      }
    }

    addLinks(model.eventToLane, 'event', 'lane', chain?.eventToLane)
    addLinks(model.laneToMid, 'lane', 'mid', chain?.laneToMid)
    addLinks(model.midToOutcome, 'mid', 'outcome', chain?.midToOutcome)

    // Draw highlighted curves last so they sit on top
    nextCurves.sort((a, b) => Number(a.highlighted) - Number(b.highlighted))
    setCurves(prev => {
      if (
        prev.length === nextCurves.length &&
        prev.every((c, i) => {
          const n = nextCurves[i]
          return c.key === n.key && c.d === n.d && c.tone === n.tone && c.highlighted === n.highlighted && c.dimmed === n.dimmed
        })
      ) {
        return prev
      }
      return nextCurves
    })
  }, [model, chain, viewMode])

  useLayoutEffect(() => {
    recomputeCurves()
  }, [recomputeCurves, visibleLanes.length, visibleMids.length, visibleOutcomes.length])

  useEffect(() => {
    const board = boardRef.current
    if (!board || viewMode !== 'flow') return
    const observer = new ResizeObserver(() => recomputeCurves())
    observer.observe(board)
    return () => observer.disconnect()
  }, [recomputeCurves, viewMode])

  const togglePin = (target: FocusTarget) => {
    setPinned(current =>
      current && current.column === target.column && current.id === target.id ? null : target,
    )
  }

  const isHighlighted = (column: ColumnKey, id: string) => {
    if (!chain) return false
    if (column === 'event') return chain.events.has(id)
    if (column === 'lane') return chain.lanes.has(id)
    if (column === 'mid') return chain.mids.has(id)
    return chain.outcomes.has(id)
  }

  const isDimmed = (column: ColumnKey, id: string) => Boolean(chain && !isHighlighted(column, id))

  const hasSelection = selectedEvents.length > 0

  return (
    <section className="surface propagation-card">
      <div className="section-head propagation-head">
        <div className="section-title">
          <span className="section-icon">
            <Network size={17} />
          </span>
          <div>
            <h2>{p('风险 → 现有路线 → 图谱传导链路', 'Risk → Existing Routes → Graph Propagation')[lang]}</h2>
            <small>
              {p(
                '直观呈现风险事件如何冲击现有路线，并沿知识图谱传导至枢纽、承运商与下游仓网；悬停或点击任意节点可追踪整条链路。',
                'See how selected risk events hit existing lanes and propagate through ontology hubs, carriers, and downstream warehouses.',
              )[lang]}
            </small>
          </div>
        </div>
        <div className="propagation-head-actions">
          {pinned && viewMode === 'flow' && (
            <button type="button" className="text-button" onClick={() => setPinned(null)}>
              {p('清除锁定高亮', 'Clear focus')[lang]}
            </button>
          )}
          <Tabs
            className="compact"
            value={viewMode}
            onChange={setViewMode}
            items={[
              {
                id: 'flow',
                label: (
                  <>
                    <Layers size={14} />
                    {p('传导链视图', 'Propagation flow')[lang]}
                  </>
                ),
              },
              {
                id: '3d',
                label: (
                  <>
                    <Network size={14} />
                    {p('3D 全量图谱', '3D full graph')[lang]}
                  </>
                ),
              },
            ]}
          />
        </div>
      </div>

      {hasSelection && (
        <div className="propagation-summary-bar">
          <div className="propagation-summary-steps">
            <span className="prop-step">
              <strong className="tnum">{model.summary.eventCount}</strong>
              {p('项风险事件', 'risk events')[lang]}
            </span>
            <ArrowRight size={13} className="prop-arrow" />
            <span className="prop-step">
              <strong className="tnum">{model.summary.laneCount}</strong>
              {p('条受影响现有路线', 'impacted lanes')[lang]}
            </span>
            <ArrowRight size={13} className="prop-arrow" />
            <span className="prop-step">
              <strong className="tnum">{model.summary.midCount}</strong>
              {p('个咽喉/枢纽与承运', 'hubs & carriers')[lang]}
            </span>
            <ArrowRight size={13} className="prop-arrow" />
            <span className="prop-step">
              <strong className="tnum">{model.summary.outcomeCount}</strong>
              {p('个下游仓网与交付中心', 'warehouses & delivery')[lang]}
            </span>
          </div>
          {branch && (
            <div className="propagation-summary-badges">
              <Badge tone="high">
                <Clock size={12} />
                {p('预计时效', 'Lead time')[lang]} {formatDelay(branch.delayDays, lang)}
              </Badge>
              <Badge tone={branch.costPressure === 'extreme' || branch.costPressure === 'high' ? 'critical' : 'guarded'}>
                {p('成本压力', 'Cost')[lang]} · {pressureLabels[branch.costPressure][lang]}
              </Badge>
              {model.summary.atRiskWarehouses > 0 && (
                <Badge tone="critical">
                  <Box size={12} />
                  {model.summary.atRiskWarehouses} {p('个风险仓预警', 'at-risk warehouses')[lang]}
                </Badge>
              )}
            </div>
          )}
        </div>
      )}

      {!hasSelection ? (
        <div className="empty propagation-empty">
          {p('请在左侧选择至少一条风险事件，立即查看「事件 → 现有路线 → 图谱传导」全景。', 'Select at least one risk event on the left to trace its route and ontology graph propagation.')[lang]}
        </div>
      ) : viewMode === 'flow' ? (
        <div className="propagation-board-wrap">
          <div className="propagation-board" ref={boardRef}>
            {svgSize.width > 0 && svgSize.height > 0 && (
              <svg
                className="propagation-svg"
                width={svgSize.width}
                height={svgSize.height}
                viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
                aria-hidden="true"
              >
                {curves.map(curve => (
                  <path
                    key={curve.key}
                    d={curve.d}
                    className={`prop-curve tone-${curve.tone} ${curve.highlighted ? 'highlighted' : ''} ${curve.dimmed ? 'dimmed' : ''}`}
                  />
                ))}
              </svg>
            )}

            {/* Column 1: Risk Events */}
            <div className="prop-column">
              <header className="prop-col-head">
                <span className="prop-col-index code">01</span>
                <div>
                  <h3>
                    <AlertTriangle size={14} />
                    {p('风险事件源', 'Risk events')[lang]}
                  </h3>
                  <small>{p('触发源与高危咽喉', 'Triggers & chokepoints')[lang]}</small>
                </div>
                <span className="prop-col-count tnum">{model.events.length}</span>
              </header>
              <div className="prop-list">
                {model.events.map(item => {
                  const active = isHighlighted('event', item.id)
                  const dim = isDimmed('event', item.id)
                  const isPinned = pinned?.column === 'event' && pinned.id === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      ref={registerRef(`event:${item.id}`)}
                      className={`prop-node tone-${item.tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => {
                        setHoveredNode({ column: 'event', id: item.id })
                        onHoverEvent(item.id)
                      }}
                      onMouseLeave={() => {
                        setHoveredNode(null)
                        onHoverEvent(null)
                      }}
                      onClick={() => togglePin({ column: 'event', id: item.id })}
                    >
                      <div className="prop-node-top">
                        <span className="code prop-node-code">{item.id}</span>
                        <Badge tone={item.tone}>
                          {item.event.score} · {t(item.tone)}
                        </Badge>
                      </div>
                      <strong className="prop-node-title">
                        {item.event.title[lang]}
                      </strong>
                      {item.anchorNames.length > 0 && (
                        <div className="prop-node-meta">{item.anchorNames.join(' · ')}</div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Column 2: Impacted Existing Routes */}
            <div className="prop-column">
              <header className="prop-col-head">
                <span className="prop-col-index code">02</span>
                <div>
                  <h3>
                    <Route size={14} />
                    {p('受影响现有路线', 'Existing routes')[lang]}
                  </h3>
                  <small>{p('暴露度与运输方式', 'Exposure & modes')[lang]}</small>
                </div>
                <span className="prop-col-count tnum">{model.lanes.length}</span>
              </header>
              <div className="prop-list">
                {visibleLanes.map(lane => {
                  const active = isHighlighted('lane', lane.id)
                  const dim = isDimmed('lane', lane.id)
                  const isPinned = pinned?.column === 'lane' && pinned.id === lane.id
                  const tone = lane.topExposure === 'must' ? 'critical' : lane.topExposure === 'main' ? 'high' : 'guarded'
                  return (
                    <div
                      key={lane.id}
                      ref={registerRef(`lane:${lane.id}`)}
                      role="button"
                      tabIndex={0}
                      className={`prop-node tone-${tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => {
                        setHoveredNode({ column: 'lane', id: lane.id })
                        onHoverLane(lane.id)
                      }}
                      onMouseLeave={() => {
                        setHoveredNode(null)
                        onHoverLane(null)
                      }}
                      onClick={() => togglePin({ column: 'lane', id: lane.id })}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          togglePin({ column: 'lane', id: lane.id })
                        }
                      }}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">{lane.label}</strong>
                        <button
                          type="button"
                          className="prop-inline-action"
                          title={p('去预案模拟优化此路线', 'Optimize this lane in Decision Lab')[lang]}
                          onClick={event => {
                            event.stopPropagation()
                            onOptimizeLane(lane.id)
                          }}
                        >
                          {p('绕行', 'Reroute')[lang]}
                          <ArrowUpRight size={12} />
                        </button>
                      </div>
                      <div className="chip-row prop-node-badges">
                        {lane.modes.slice(0, 2).map(item => (
                          <Badge key={item.mode} tone={item.exposure === 'must' ? 'critical' : item.exposure === 'main' ? 'high' : 'plain'}>
                            {t(item.mode)} · {t(item.exposure)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )
                })}
                {model.lanes.length > MAX_VISIBLE && (
                  <button
                    type="button"
                    className="prop-more-btn"
                    onClick={() => setShowAllLanes(v => !v)}
                  >
                    {showAllLanes
                      ? p('收起路线列表', 'Show fewer lanes')[lang]
                      : `${p('展开其余', 'Show')[lang]} ${model.lanes.length - MAX_VISIBLE} ${p('条路线', 'more lanes')[lang]}`}
                  </button>
                )}
              </div>
            </div>

            {/* Column 3: Graph Hubs, Bottlenecks & Carriers */}
            <div className="prop-column">
              <header className="prop-col-head">
                <span className="prop-col-index code">03</span>
                <div>
                  <h3>
                    <GitFork size={14} />
                    {p('图谱枢纽与承运', 'Hubs & carriers')[lang]}
                  </h3>
                  <small>{p('本体关系风险传导', 'Ontology propagation')[lang]}</small>
                </div>
                <span className="prop-col-count tnum">{model.midNodes.length}</span>
              </header>
              <div className="prop-list">
                {visibleMids.map(item => {
                  const active = isHighlighted('mid', item.id)
                  const dim = isDimmed('mid', item.id)
                  const isPinned = pinned?.column === 'mid' && pinned.id === item.id
                  const tone = item.direct ? 'critical' : 'high'
                  return (
                    <button
                      key={item.id}
                      type="button"
                      ref={registerRef(`mid:${item.id}`)}
                      className={`prop-node tone-${tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => setHoveredNode({ column: 'mid', id: item.id })}
                      onMouseLeave={() => setHoveredNode(null)}
                      onClick={() => togglePin({ column: 'mid', id: item.id })}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">{item.node.name[lang]}</strong>
                        <Badge tone={tone}>
                          {item.direct ? p('直接暴露', 'Direct')[lang] : p('传导波及', 'Propagated')[lang]}
                        </Badge>
                      </div>
                      <div className="prop-node-meta">
                        {entityTypeLabels[item.node.type][lang]} · {item.node.country[lang]}
                      </div>
                    </button>
                  )
                })}
                {model.midNodes.length > MAX_VISIBLE && (
                  <button
                    type="button"
                    className="prop-more-btn"
                    onClick={() => setShowAllMid(v => !v)}
                  >
                    {showAllMid
                      ? p('收起图谱节点', 'Show fewer nodes')[lang]
                      : `${p('展开其余', 'Show')[lang]} ${model.midNodes.length - MAX_VISIBLE} ${p('个节点', 'more nodes')[lang]}`}
                  </button>
                )}
              </div>
            </div>

            {/* Column 4: Warehouses & Delivery Outcomes */}
            <div className="prop-column">
              <header className="prop-col-head">
                <span className="prop-col-index code">04</span>
                <div>
                  <h3>
                    <Warehouse size={14} />
                    {p('仓网与交付后果', 'Warehouses & delivery')[lang]}
                  </h3>
                  <small>{p('下游库存与履约风险', 'Inventory & SLA impact')[lang]}</small>
                </div>
                <span className="prop-col-count tnum">{model.outcomes.length}</span>
              </header>
              <div className="prop-list">
                {visibleOutcomes.map(item => {
                  const active = isHighlighted('outcome', item.id)
                  const dim = isDimmed('outcome', item.id)
                  const isPinned = pinned?.column === 'outcome' && pinned.id === item.id
                  const tone = inventoryTones[item.level]
                  const statusLabel =
                    item.level === 'exposed'
                      ? p('风险已传导', 'Exposed')[lang]
                      : inventoryLabels[item.level][lang]
                  return (
                    <button
                      key={item.id}
                      type="button"
                      ref={registerRef(`outcome:${item.id}`)}
                      className={`prop-node tone-${tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => setHoveredNode({ column: 'outcome', id: item.id })}
                      onMouseLeave={() => setHoveredNode(null)}
                      onClick={() => togglePin({ column: 'outcome', id: item.id })}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">{item.node.name[lang]}</strong>
                        <Badge tone={tone}>{statusLabel}</Badge>
                      </div>
                      <p className="prop-node-sub">
                        {item.reason?.[lang] ?? item.node.constraint[lang]}
                      </p>
                    </button>
                  )
                })}
                {model.outcomes.length > MAX_VISIBLE && (
                  <button
                    type="button"
                    className="prop-more-btn"
                    onClick={() => setShowAllOutcomes(v => !v)}
                  >
                    {showAllOutcomes
                      ? p('收起下游节点', 'Show fewer outcomes')[lang]
                      : `${p('展开其余', 'Show')[lang]} ${model.outcomes.length - MAX_VISIBLE} ${p('个下游节点', 'more outcomes')[lang]}`}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="propagation-footer">
            <span className="muted">
              {zh
                ? '提示：已自动完成风险传导计算。如需深度多轮博弈推演或直接制定绕行/仓网预案，可一键直达：'
                : 'Propagation is live. Jump straight to multi-round agent simulation or route/warehouse planning:'}
            </span>
            <div className="propagation-footer-actions">
              <button type="button" className="button" onClick={onOpenSimulation}>
                <GitFork size={14} />
                {p('多轮博弈推演与人设', 'Multi-round simulation')[lang]}
              </button>
              <button type="button" className="button primary" onClick={onOpenDecisionLab}>
                <Route size={14} />
                {p('直接制定绕行与仓网预案', 'Open Decision Lab')[lang]}
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      ) : state.ontology ? (
        <div className="propagation-3d-wrap">
          <OntologyNetwork
            graph={state.ontology}
            personas={state.personas}
            events={selectedEvents}
            lang={lang}
            title={t('ontology')}
            defaultRiskChainOnly
          />
        </div>
      ) : (
        <div className="empty propagation-empty">
          {p('正在加载知识图谱…', 'Loading ontology graph…')[lang]}
        </div>
      )}
    </section>
  )
}
