import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Bot, ChevronDown, ChevronRight, Flame, Globe2, Info, Layers, LayoutGrid, Maximize2, Minimize2, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { pair as p } from '../../i18n'
import { entityTypeLabels, networkExposure, nodeLanes } from '../../services/simulationContext'
import { laneLabel } from '../../services/scenarioCatalog'
import type { AgentPersona, EntityType, Language, OntologyEdge, OntologyGraph, RelationType, RiskEvent } from '../../types'
import { Badge } from '../ui'
import type { GraphViewMode } from './OntologyGraph3D'
import { formatEdgeProps, formatNodeProps, nodeCity } from './ontologyInspectorFormat'

const OntologyGraph3D = lazy(() => import('./OntologyGraph3D').then(m => ({ default: m.OntologyGraph3D })))

const entityTypes = entityTypeLabels

const relations: Record<RelationType, { label: ReturnType<typeof p>; color: string; dash?: string }> = {
  SUPPLIES: { label: p('供应与运输 (SUPPLIES)', 'Supplies'), color: 'var(--primary-text)' },
  STOCKS: { label: p('库存持有 (STOCKS)', 'Stocks'), color: 'var(--violet)', dash: '6 3' },
  OPERATED_BY: { label: p('运营依托 (OPERATED_BY)', 'Operated by'), color: 'var(--good)', dash: '8 4' },
  DEPENDS_ON: { label: p('服务依赖 (DEPENDS_ON)', 'Depends on'), color: 'var(--muted)', dash: '2 4' },
  CONTRACTS: { label: p('合约委托 (CONTRACTS)', 'Contracts'), color: 'var(--high)', dash: '10 4' },
  EXPOSED_TO: { label: p('风险暴露 (EXPOSED_TO)', 'Exposed to'), color: 'var(--critical)', dash: '3 3' },
}

const relationTypes = Object.keys(relations) as RelationType[]

const viewModes: { id: GraphViewMode; label: ReturnType<typeof p>; icon: typeof Layers }[] = [
  { id: 'layered', label: p('立体分层', '3D Layered'), icon: Layers },
  { id: 'sphere', label: p('全局球体', '3D Sphere'), icon: Globe2 },
  { id: 'topdown', label: p('俯视平面', 'Top-Down'), icon: LayoutGrid },
]

const labels = {
  reset: p('重置视角', 'Reset view'),
  zoomIn: p('放大', 'Zoom in'),
  zoomOut: p('缩小', 'Zoom out'),
  fullscreen: p('全屏视图', 'Fullscreen'),
  exitFullscreen: p('退出全屏', 'Exit fullscreen'),
  all: p('所有实体类型', 'All entity types'),
  filter: p('实体类型筛选', 'Filter entity types'),
  riskChain: p('仅看风险传导链', 'Risk chain only'),
  direct: p('直接暴露', 'Direct exposure'),
  downstream: p('风险已传导', 'Downstream exposure'),
  clear: p('未命中当前事件', 'No current exposure'),
  capability: p('能力', 'Capabilities'),
  constraint: p('业务约束', 'Operating constraints'),
  lanes: p('关联线路', 'Related lanes'),
  noLanes: p('图谱暂无关联线路', 'No lanes linked in the ontology'),
  hint: p('左键拖拽旋转 · 右键平移 · 滚轮缩放 · 点击节点或连线查看属性', 'Drag to orbit · Right-drag to pan · Scroll to zoom · Click node or link to inspect'),
  close: p('关闭详情', 'Close inspector'),
}

export function OntologyNetwork({ graph, personas, events, lang, title, openPersona, focusEntityId, defaultRiskChainOnly = false }: {
  graph: OntologyGraph
  personas: AgentPersona[]
  events: RiskEvent[]
  lang: Language
  title: string
  openPersona?: (id: string) => void
  focusEntityId?: string | null
  defaultRiskChainOnly?: boolean
}) {
  const [mode, setMode] = useState<GraphViewMode>('layered')
  const [selected, setSelected] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [filter, setFilter] = useState<EntityType | ''>('')
  const [relation, setRelation] = useState<RelationType | null>(null)
  const [riskChainOnly, setRiskChainOnly] = useState(defaultRiskChainOnly)
  const [fullscreen, setFullscreen] = useState(false)
  const [metaOpen, setMetaOpen] = useState(false)
  const [showAllEdges, setShowAllEdges] = useState(false)
  const [expandedEdgeId, setExpandedEdgeId] = useState<string | null>(null)
  const [resetNonce, setResetNonce] = useState(0)
  const [zoomAction, setZoomAction] = useState<{ dir: 1 | -1; nonce: number } | null>(null)

  const selectNode = (id: string | null) => {
    setSelected(id)
    setSelectedEdgeId(null)
  }

  const selectEdge = (id: string | null) => {
    setSelectedEdgeId(id)
    setSelected(null)
  }

  useEffect(() => {
    setShowAllEdges(false)
    setExpandedEdgeId(null)
  }, [selected])

  useEffect(() => {
    if (focusEntityId) {
      setSelected(focusEntityId)
      setSelectedEdgeId(null)
      setFilter('')
      setRelation(null)
    }
  }, [focusEntityId])

  const exposure = useMemo(() => networkExposure(graph, events), [graph, events])
  const nodeById = useMemo(() => new Map(graph.nodes.map(item => [item.id, item])), [graph.nodes])
  const node = selected ? nodeById.get(selected) : undefined
  const selectedEdge = useMemo(
    () => (selectedEdgeId ? graph.edges.find(e => (e.id ?? `${e.type}_${e.source}_${e.target}`) === selectedEdgeId) : undefined),
    [graph.edges, selectedEdgeId],
  )
  const relatedLanes = node ? nodeLanes(graph, node) : []
  const nodeAgents = node ? personas.filter(persona => persona.entityId === node.id) : []
  const incidentEdges = node ? graph.edges.filter(edge => edge.source === node.id || edge.target === node.id) : []
  const visibleEdges = showAllEdges ? incidentEdges : incidentEdges.slice(0, 4)
  const city = node ? nodeCity(node.props) : null
  const status = node && (exposure.direct.has(node.id) ? 'direct' : exposure.affected.has(node.id) ? 'downstream' : 'clear')
  const exposedCount = exposure.affected.size
  const agentNodeCount = useMemo(() => new Set(personas.map(persona => persona.entityId)).size, [personas])
  const unitSpec = graph.meta?.units
    ? `${graph.meta.units.quantity} / ${graph.meta.units.time} / ${graph.meta.units.price}`
    : null

  function resetAll() {
    setSelected(null)
    setSelectedEdgeId(null)
    setFilter('')
    setRelation(null)
    setRiskChainOnly(false)
    setResetNonce(n => n + 1)
  }

  return (
    <section className={`surface ontology-panel ${fullscreen ? 'ontology-fullscreen' : ''}`}>
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          <small>
            {graph.nodes.length} {p('实体', 'entities')[lang]} · {graph.edges.length} {p('关系', 'links')[lang]} · {agentNodeCount} Agent
            {unitSpec && <> · {unitSpec}</>}
            {exposedCount > 0 && <> · <span className="ontology-exposed-stat">{exposedCount} {p('受风险波及', 'exposed')[lang]}</span></>}
            {graph.meta && (
              <button
                type="button"
                className="ontology-meta-btn"
                aria-expanded={metaOpen}
                onClick={() => setMetaOpen(v => !v)}
              >
                <Info size={12} />
                {p('图谱元信息', 'Graph meta')[lang]}
              </button>
            )}
          </small>
        </div>
        <div className="ontology-mode-group" role="tablist" aria-label={p('视图模式', 'View mode')[lang]}>
          {viewModes.map(item => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                role="tab"
                aria-selected={mode === item.id}
                className={`ontology-mode-btn ${mode === item.id ? 'active' : ''}`}
                onClick={() => setMode(item.id)}
              >
                <Icon size={14} />
                {item.label[lang]}
              </button>
            )
          })}
        </div>
      </div>

      <div className="ontology-tools">
        <div className="ontology-tools-left">
          <select
            aria-label={labels.filter[lang]}
            value={filter}
            onChange={event => {
              setFilter(event.target.value as EntityType | '')
              setSelected(null)
              setSelectedEdgeId(null)
            }}
          >
            <option value="">{labels.all[lang]}</option>
            {Object.entries(entityTypes).map(([type, label]) => (
              <option key={type} value={type}>{label[lang]}</option>
            ))}
          </select>
          <button
            className={`chip ontology-risk-toggle ${riskChainOnly ? 'active' : ''}`}
            aria-pressed={riskChainOnly}
            onClick={() => setRiskChainOnly(v => !v)}
          >
            <Flame size={14} />
            {labels.riskChain[lang]}
          </button>
        </div>
        <div className="ontology-zoom">
          <button
            className="icon-button"
            aria-label={labels.zoomOut[lang]}
            title={labels.zoomOut[lang]}
            onClick={() => setZoomAction(prev => ({ dir: -1, nonce: (prev?.nonce ?? 0) + 1 }))}
          >
            <Minus size={16} />
          </button>
          <button
            className="icon-button"
            aria-label={labels.zoomIn[lang]}
            title={labels.zoomIn[lang]}
            onClick={() => setZoomAction(prev => ({ dir: 1, nonce: (prev?.nonce ?? 0) + 1 }))}
          >
            <Plus size={16} />
          </button>
          <button className="button" onClick={resetAll}>
            <RotateCcw size={14} />
            {labels.reset[lang]}
          </button>
          <button
            className="icon-button"
            aria-label={fullscreen ? labels.exitFullscreen[lang] : labels.fullscreen[lang]}
            title={fullscreen ? labels.exitFullscreen[lang] : labels.fullscreen[lang]}
            onClick={() => setFullscreen(v => !v)}
          >
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>

      <div className="ontology-legend">
        {relationTypes.map(type => (
          <button
            key={type}
            className="chip"
            aria-pressed={relation === type}
            title={type}
            onClick={() => setRelation(current => current === type ? null : type)}
          >
            <svg width="21" height="10" aria-hidden="true">
              <path d="M0 5h21" strokeWidth={2} stroke={relations[type].color} strokeDasharray={relations[type].dash} />
            </svg>
            {relations[type].label[lang]}
          </button>
        ))}
      </div>

      {metaOpen && graph.meta && (
        <div className="ontology-meta-drawer">
          <div className="ontology-meta-head">
            <strong>{graph.meta.name} · v{graph.meta.version}</strong>
            <button type="button" className="icon-button mini" aria-label={labels.close[lang]} onClick={() => setMetaOpen(false)}>
              <X size={13} />
            </button>
          </div>
          <p className="muted">{graph.meta.assumptions}</p>
          <div className="ontology-meta-notes">
            <span><strong>{p('智能体策略', 'Agent policy')[lang]}：</strong>{graph.meta.agent_policy}</span>
            <span><strong>{p('外部风险注记', 'External risk note')[lang]}：</strong>{graph.meta.external_risk_note}</span>
            {graph.fictionalDisclaimer && <span className="muted">{graph.fictionalDisclaimer}</span>}
          </div>
          {graph.meta.decisions.length > 0 && (
            <div className="ontology-meta-decisions">
              {graph.meta.decisions.map(item => (
                <Badge key={item.id} tone="plain">{item.id}: {item.decision} ({item.by}, {item.on})</Badge>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="ontology-stage-wrap">
        <Suspense fallback={<div className="empty" role="status">{p('正在加载 3D 知识图谱…', 'Loading 3D ontology graph…')[lang]}</div>}>
          <OntologyGraph3D
            graph={graph}
            personas={personas}
            exposure={exposure}
            lang={lang}
            mode={mode}
            selectedId={selected}
            onSelect={selectNode}
            selectedEdgeId={selectedEdgeId}
            onSelectEdge={selectEdge}
            filterType={filter}
            activeRelation={relation}
            riskChainOnly={riskChainOnly}
            resetNonce={resetNonce}
            zoomAction={zoomAction}
          />
        </Suspense>

        <div className="ontology-hint">{labels.hint[lang]}</div>

        {node && status && (
          <aside className="ontology-inspector-float" aria-label={node.name[lang]}>
            <div className="ontology-inspector-title">
              <div>
                <h3>{node.name[lang]}</h3>
                <p className="muted">
                  <span className="code">{node.id}</span> · {node.country[lang]}{city ? ` · ${city}` : ''} · {entityTypes[node.type][lang]}
                </p>
              </div>
              <div className="ontology-inspector-actions">
                <Badge tone={node.isAgentEligible ? 'good' : 'plain'}>
                  {node.isAgentEligible ? 'Agent' : p('非 Agent', 'Non-Agent')[lang]}
                </Badge>
                <Badge tone={status === 'direct' ? 'critical' : status === 'downstream' ? 'high' : 'plain'}>
                  {labels[status][lang]}
                </Badge>
                <button className="icon-button mini" aria-label={labels.close[lang]} onClick={() => setSelected(null)}>
                  <X size={14} />
                </button>
              </div>
            </div>
            <dl>
              <div><dt>{labels.capability[lang]}</dt><dd>{node.summary ?? node.capability[lang]}</dd></div>
              <div><dt>{labels.constraint[lang]}</dt><dd>{node.constraint[lang]}</dd></div>
            </dl>
            {node.props && <NodePropsGrid props={node.props} lang={lang} />}
            {incidentEdges.length > 0 && (
              <div className="ontology-inspector-facts">
                <div className="ontology-facts-head">
                  <strong>{p(`关联关系 (${incidentEdges.length})`, `Connected relationships (${incidentEdges.length})`)[lang]}</strong>
                  {incidentEdges.length > 4 && (
                    <button type="button" className="ontology-edge-toggle" onClick={() => setShowAllEdges(v => !v)}>
                      {showAllEdges
                        ? p('收起', 'Show fewer')[lang]
                        : p(`展开全部 ${incidentEdges.length} 条`, `Show all ${incidentEdges.length}`)[lang]}
                    </button>
                  )}
                </div>
                <ul>
                  {visibleEdges.map(edge => {
                    const edgeKey = edge.id ?? `${edge.type}_${edge.source}_${edge.target}`
                    return (
                      <EdgeFactCard
                        key={edgeKey}
                        edge={edge}
                        edgeKey={edgeKey}
                        currentNodeId={node.id}
                        nodeById={nodeById}
                        lang={lang}
                        expanded={expandedEdgeId === edgeKey}
                        onToggle={() => setExpandedEdgeId(cur => (cur === edgeKey ? null : edgeKey))}
                        onSelectNode={setSelected}
                      />
                    )
                  })}
                </ul>
              </div>
            )}
            <div className="chip-row ontology-inspector-lanes">
              {relatedLanes.length ? (
                <>
                  <strong>{labels.lanes[lang]}</strong>
                  {relatedLanes.map(id => <span key={id} title={id}><Badge>{laneLabel(id, lang)}</Badge></span>)}
                </>
              ) : (
                <small className="muted">{labels.noLanes[lang]}</small>
              )}
            </div>
            {openPersona && nodeAgents.length > 0 && (
              <div className="chip-row">
                {nodeAgents.map(persona => (
                  <button className="button" key={persona.id} onClick={() => openPersona(persona.id)}>
                    <Bot size={14} />
                    {p('查看节点人设', 'Open node persona')[lang]}
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        {selectedEdge && !node && (
          <EdgeInspector
            edge={selectedEdge}
            edgeId={selectedEdgeId!}
            nodeById={nodeById}
            lang={lang}
            onSelectNode={selectNode}
            onClose={() => setSelectedEdgeId(null)}
          />
        )}
      </div>

      <div className="ontology-status">
        <span><i className="legend-dot critical" />{labels.direct[lang]}</span>
        <span><i className="legend-dot high" />{labels.downstream[lang]}</span>
        <span><i className="ontology-shape-diamond" />{entityTypes.chokepoint[lang]} / {entityTypes.airspace[lang]}</span>
        <span><Bot size={14} />{p('AI 徽章 = 已挂载节点人设', 'AI badge = Node persona attached')[lang]}</span>
      </div>
    </section>
  )
}

function EdgeInspector({
  edge,
  edgeId,
  nodeById,
  lang,
  onSelectNode,
  onClose,
}: {
  edge: OntologyEdge
  edgeId: string
  nodeById: Map<string, OntologyGraph['nodes'][number]>
  lang: Language
  onSelectNode: (id: string) => void
  onClose: () => void
}) {
  const fromName = nodeById.get(edge.source)?.name[lang] ?? edge.source
  const toName = nodeById.get(edge.target)?.name[lang] ?? edge.target
  const { summary, details } = formatEdgeProps(edge, lang)

  return (
    <aside className="ontology-inspector-float" aria-label={edgeId}>
      <div className="ontology-inspector-title">
        <div>
          <h3>{relations[edge.type].label[lang]}</h3>
          <p className="muted"><span className="code">{edgeId}</span></p>
        </div>
        <button className="icon-button mini" aria-label={labels.close[lang]} onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      <div className="ontology-edge-card" style={{ marginTop: 10 }}>
        <div className="ontology-edge-meta">
          <button type="button" className="ontology-edge-peer" onClick={() => onSelectNode(edge.source)}>
            {fromName}
          </button>
          <span className="muted">→</span>
          <button type="button" className="ontology-edge-peer" onClick={() => onSelectNode(edge.target)}>
            {toName}
          </button>
        </div>
        {edge.fact && (
          <div className="ontology-prop-wide">
            <span>fact</span>
            <p>{edge.fact}</p>
          </div>
        )}
        {summary.length > 0 && (
          <div className="chip-row ontology-edge-chips">
            {summary.map(chip => (
              <Badge key={chip.key} tone={chip.tone ?? 'plain'}>
                {chip.label}: {chip.value}
              </Badge>
            ))}
          </div>
        )}
      </div>

      {details.length > 0 && (
        <div className="ontology-inspector-props">
          <strong>{p('关系属性明细', 'Relationship attributes')[lang]}</strong>
          <div className="ontology-prop-grid">
            {details.map(entry => (
              <div key={entry.key} className="ontology-prop-item">
                <span>{entry.label}</span>
                <strong>{entry.value}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {edge.lanes.length > 0 && (
        <div className="chip-row ontology-inspector-lanes" style={{ marginTop: 8 }}>
          <strong>{labels.lanes[lang]}</strong>
          {edge.lanes.map(id => (
            <span key={id} title={id}><Badge>{laneLabel(id, lang)}</Badge></span>
          ))}
        </div>
      )}
    </aside>
  )
}

function NodePropsGrid({ props, lang }: { props: Record<string, unknown>; lang: Language }) {
  const { compact, wide } = formatNodeProps(props, lang)
  if (!compact.length && !wide.length) return null
  return (
    <div className="ontology-inspector-props">
      <strong>{p('节点业务属性', 'Node attributes')[lang]}</strong>
      {compact.length > 0 && (
        <div className="ontology-prop-grid">
          {compact.map(entry => (
            <div key={entry.key} className="ontology-prop-item">
              <span>{entry.label}</span>
              <strong>{entry.value}</strong>
            </div>
          ))}
        </div>
      )}
      {wide.map(entry => (
        <div key={entry.key} className="ontology-prop-wide">
          <span>{entry.label}</span>
          <p>{entry.value}</p>
        </div>
      ))}
    </div>
  )
}

function EdgeFactCard({
  edge,
  edgeKey,
  currentNodeId,
  nodeById,
  lang,
  expanded,
  onToggle,
  onSelectNode,
}: {
  edge: OntologyEdge
  edgeKey: string
  currentNodeId: string
  nodeById: Map<string, OntologyGraph['nodes'][number]>
  lang: Language
  expanded: boolean
  onToggle: () => void
  onSelectNode: (id: string) => void
}) {
  const outgoing = edge.source === currentNodeId
  const peerId = outgoing ? edge.target : edge.source
  const peerName = nodeById.get(peerId)?.name[lang] ?? peerId
  const { summary, details } = formatEdgeProps(edge, lang)

  return (
    <li className="ontology-edge-card">
      <div className="ontology-edge-head">
        <div className="ontology-edge-meta">
          <span className="code">{edge.type}</span>
          <button
            type="button"
            className="ontology-edge-peer"
            title={peerId}
            onClick={() => onSelectNode(peerId)}
          >
            {outgoing ? `→ ${peerName}` : `← ${peerName}`}
          </button>
        </div>
        {(details.length > 0 || edge.id) && (
          <button
            type="button"
            className="ontology-edge-toggle"
            aria-expanded={expanded}
            onClick={onToggle}
          >
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {p('属性', 'Props')[lang]}
          </button>
        )}
      </div>
      {edge.fact && <p className="ontology-edge-fact"><span className="code">fact</span> · {edge.fact}</p>}
      {summary.length > 0 && (
        <div className="chip-row ontology-edge-chips">
          {summary.map(chip => (
            <Badge key={chip.key} tone={chip.tone ?? 'plain'}>
              {chip.label}: {chip.value}
            </Badge>
          ))}
        </div>
      )}
      {expanded && (
        <div className="ontology-edge-detail">
          {edge.id && (
            <div className="ontology-edge-detail-row">
              <span className="code">id</span>
              <span className="code">{edge.id}</span>
            </div>
          )}
          {details.map(entry => (
            <div key={entry.key} className="ontology-edge-detail-row">
              <span>{entry.label}</span>
              <span>{entry.value}</span>
            </div>
          ))}
        </div>
      )}
    </li>
  )
}
