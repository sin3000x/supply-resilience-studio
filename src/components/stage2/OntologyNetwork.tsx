import { useEffect, useMemo, useState } from 'react'
import { Bot, Flame, Globe2, Layers, LayoutGrid, Maximize2, Minimize2, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { pair as p } from '../../i18n'
import { entityTypeLabels, networkExposure, nodeLanes } from '../../services/simulationContext'
import { laneLabel } from '../../data/demoScenario'
import type { AgentPersona, EntityType, Language, OntologyGraph, RelationType, RiskEvent } from '../../types'
import { Badge } from '../ui'
import { OntologyGraph3D, type GraphViewMode } from './OntologyGraph3D'

const entityTypes = entityTypeLabels

const relations: Record<RelationType, { label: ReturnType<typeof p>; color: string; dash?: string }> = {
  REPLENISHES: { label: p('补货流向', 'Replenishment'), color: 'var(--primary-text)' },
  TRANSFERS_TO: { label: p('跨仓调拨', 'Warehouse transfer'), color: 'var(--good)', dash: '8 4' },
  OPERATES_ON: { label: p('运力承运', 'Carrier service'), color: 'var(--muted)', dash: '2 4' },
  CLEARS_AT: { label: p('清关代理', 'Customs clearance'), color: 'var(--violet)', dash: '6 3 2 3' },
  FALLBACK_FOR: { label: p('替代备份', 'Fallback'), color: 'var(--high)', dash: '11 5' },
  EXPOSED_TO: { label: p('风险暴露', 'Risk exposure'), color: 'var(--critical)', dash: '3 3' },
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
  hint: p('左键拖拽旋转 · 右键平移 · 滚轮缩放 · 点击节点追踪上下游', 'Drag to orbit · Right-drag to pan · Scroll to zoom · Click node to trace chain'),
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
  const [filter, setFilter] = useState<EntityType | ''>('')
  const [relation, setRelation] = useState<RelationType | null>(null)
  const [riskChainOnly, setRiskChainOnly] = useState(defaultRiskChainOnly)
  const [fullscreen, setFullscreen] = useState(false)
  const [resetNonce, setResetNonce] = useState(0)
  const [zoomAction, setZoomAction] = useState<{ dir: 1 | -1; nonce: number } | null>(null)

  useEffect(() => {
    if (focusEntityId) {
      setSelected(focusEntityId)
      setFilter('')
      setRelation(null)
    }
  }, [focusEntityId])

  const exposure = useMemo(() => networkExposure(graph, events), [graph, events])
  const node = graph.nodes.find(item => item.id === selected)
  const relatedLanes = node ? nodeLanes(graph, node) : []
  const nodeAgents = node ? personas.filter(persona => persona.entityId === node.id) : []
  const status = node && (exposure.direct.has(node.id) ? 'direct' : exposure.affected.has(node.id) ? 'downstream' : 'clear')
  const exposedCount = exposure.affected.size

  function resetAll() {
    setSelected(null)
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
            {graph.nodes.length} {p('实体', 'entities')[lang]} · {graph.edges.length} {p('关系', 'links')[lang]}
            {exposedCount > 0 && <> · <span className="ontology-exposed-stat">{exposedCount} {p('受风险波及', 'exposed')[lang]}</span></>}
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

      <div className="ontology-stage-wrap">
        <OntologyGraph3D
          graph={graph}
          personas={personas}
          exposure={exposure}
          lang={lang}
          mode={mode}
          selectedId={selected}
          onSelect={setSelected}
          filterType={filter}
          activeRelation={relation}
          riskChainOnly={riskChainOnly}
          resetNonce={resetNonce}
          zoomAction={zoomAction}
        />

        <div className="ontology-hint">{labels.hint[lang]}</div>

        {node && status && (
          <aside className="ontology-inspector-float" aria-label={node.name[lang]}>
            <div className="ontology-inspector-title">
              <div>
                <h3>{node.name[lang]}</h3>
                <p className="muted">{node.country[lang]} · {entityTypes[node.type][lang]}</p>
              </div>
              <div className="ontology-inspector-actions">
                <Badge tone={status === 'direct' ? 'critical' : status === 'downstream' ? 'high' : 'plain'}>
                  {labels[status][lang]}
                </Badge>
                <button className="icon-button mini" aria-label={labels.close[lang]} onClick={() => setSelected(null)}>
                  <X size={14} />
                </button>
              </div>
            </div>
            <dl>
              <div><dt>{labels.capability[lang]}</dt><dd>{node.capability[lang]}</dd></div>
              <div><dt>{labels.constraint[lang]}</dt><dd>{node.constraint[lang]}</dd></div>
            </dl>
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
      </div>

      <div className="ontology-status">
        <span><i className="legend-dot critical" />{labels.direct[lang]}</span>
        <span><i className="legend-dot high" />{labels.downstream[lang]}</span>
        <span><i className="ontology-shape-diamond" />{entityTypes.bottleneck[lang]}</span>
        <span><Bot size={14} />{p('AI 徽章 = 已挂载节点人设', 'AI badge = Node persona attached')[lang]}</span>
      </div>
    </section>
  )
}
