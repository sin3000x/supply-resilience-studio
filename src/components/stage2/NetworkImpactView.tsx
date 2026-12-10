import { useState } from 'react'
import {
  ArrowRight, Bot, Box, Clock, FileText, GitFork, Heart, MapPin,
  MessageSquare, Network, Play, Printer, Repeat2, Route, Send, Settings2,
  TrendingUp, Users, X,
} from 'lucide-react'
import { laneLabel, uniqueLanes } from '../../data/demoScenario'
import { deriveSelectedImpacts } from '../../services/riskIntelligenceService'
import { mirofishSimulationService } from '../../services/mirofishSimulationService'
import {
  activeBranch, entityTypeLabels, formatDelay, inventoryLabels,
  likelihoodLabels, pressureLabels, simulationTracks, stanceLabels,
} from '../../services/simulationContext'
import { pair as p, translator } from '../../i18n'
import type {
  AgentPersona, AgentStance, AppState, EntityType, Localized,
  OasisActionType, OasisPost, Stage,
} from '../../types'
import { Badge, Metric, Modal, Tabs, Toggle } from '../ui'
import { OntologyNetwork } from './OntologyNetwork'

const tones = { baseline: 'guarded', proactive: 'good', compound: 'critical' }
const levelTones = { low: 'good', medium: 'high', high: 'critical', extreme: 'critical' }
const inventoryTones = { healthy: 'good', warning: 'high', redline: 'critical' }
const stanceTones: Record<AgentStance, 'good' | 'guarded' | 'critical' | 'plain'> = {
  supportive: 'good',
  neutral: 'guarded',
  opposing: 'critical',
  observer: 'plain',
}
const actionLabels: Record<OasisActionType, Localized> = {
  post: p('广播 POST', 'POST'),
  reply: p('回复 REPLY', 'REPLY'),
  endorse: p('附议 ENDORSE', 'ENDORSE'),
  veto: p('否决 VETO', 'VETO'),
}
const actionTones: Record<OasisActionType, 'guarded' | 'plain' | 'good' | 'critical'> = {
  post: 'guarded',
  reply: 'plain',
  endorse: 'good',
  veto: 'critical',
}

const labels = {
  likelihood: p('可能性', 'Likelihood'), leadTime: p('时效影响', 'Lead-time impact'),
  pressure: p('成本压力', 'Cost pressure'), water: p('库存水位', 'Inventory levels'),
  delayBasis: p('时效依据', 'Lead-time basis'), history: p('画像依据', 'Historical basis'),
  redLines: p('战略底线', 'Strategic red lines'), constraints: p('现实约束', 'Operating constraints'),
  actionSpace: p('行动空间', 'Action space'), stance: p('决策倾向', 'Decision stance'),
  settlement: p('多方共识', 'Consensus'),
  loading: p('正在准备 OASIS 社交模拟…', 'Preparing OASIS social simulation…'),
  failed: p('推演服务暂不可用，请重试。', 'Simulation service is unavailable. Try again.'),
  demo: p('OASIS 社交模拟', 'OASIS Social Sim'),
}
type PersonaEdit = Partial<Pick<AgentPersona, 'stance' | 'enabled'>>

export function NetworkImpactView({ state, go, toggleEvent, run, setBranch, updatePersona }: {
  state: AppState; go: (stage: Stage) => void; toggleEvent: (id: string) => void; run: () => void;
  setBranch: (id: string) => void; updatePersona: (id: string, patch: PersonaEdit) => void
}) {
  const t = translator(state.language)
  const lang = state.language
  // MiroFish 工作流顺序：1. 知识图谱与本体 → 2. 节点人设 → 3. OASIS 社交模拟
  const [view, setView] = useState<'graph' | 'personas' | 'sim'>('graph')
  const [reportTab, setReportTab] = useState<'summary' | 'lanes' | 'warehouses'>('summary')
  const [openReport, setOpenReport] = useState(false)
  const [focusedPersona, setFocusedPersona] = useState<string | null>(null)
  const [focusEntityId, setFocusEntityId] = useState<string | null>(null)
  const [personaFilter, setPersonaFilter] = useState<EntityType | ''>('')

  // OASIS 社交模拟画布筛选与采访状态
  const [roundFilter, setRoundFilter] = useState<number | 'all'>('all')
  const [actionFilter, setActionFilter] = useState<OasisActionType | 'all'>('all')
  const [authorFilter, setAuthorFilter] = useState<string>('')
  const [interviewOpen, setInterviewOpen] = useState<boolean>(false)
  const [interviewAgentId, setInterviewAgentId] = useState<string>('')
  const [interviewQuestion, setInterviewQuestion] = useState<string>('')
  const [interviewAnswer, setInterviewAnswer] = useState<Localized | null>(null)
  const [interviewBusy, setInterviewBusy] = useState(false)

  const branch = activeBranch(state.simulation, state.branchId)
  const rounds = state.simulation?.rounds ?? []
  const round = rounds.find(item => item.branches.some(candidate => candidate.id === branch?.id))
  const oasis = state.simulation?.oasis
  const eventStrip = state.events.filter(event => state.selectedEventIds.includes(event.id))
  const impacts = deriveSelectedImpacts(state.events, state.selectedEventIds)
  const laneIds = uniqueLanes(impacts)
  const atRisk = branch?.warehouses.filter(item => item.level !== 'healthy') ?? []

  const reportMetrics = branch && <div className="report-metrics">
    <Metric label={t('laneImpact')} value={laneIds.length} icon={<Route size={15} />} tone="guarded" />
    <Metric label={labels.leadTime[lang]} value={formatDelay(branch.delayDays, lang)} icon={<Clock size={15} />} tone="high" />
    <Metric label={t('atRisk')} value={atRisk.length} icon={<Box size={15} />} tone="critical" />
    <Metric label={labels.pressure[lang]} value={pressureLabels[branch.costPressure][lang]} icon={<TrendingUp size={15} />} tone={levelTones[branch.costPressure]} />
  </div>
  const reportWarehouses = <div className="report-list">{branch?.warehouses.map(warehouse => <div key={warehouse.entityId}>
    <div><strong>{warehouse.warehouse[lang]}</strong><small>{warehouse.reason[lang]}</small></div>
    <Badge tone={inventoryTones[warehouse.level]}>{inventoryLabels[warehouse.level][lang]}</Badge>
  </div>)}</div>
  const reportLanes = <div className="report-list">{laneIds.length ? laneIds.map(id => <div key={id}>
    <div><strong className="code">{id}</strong><small>{laneLabel(id, lang)}</small></div>
    <div className="chip-row">{impacts.filter(item => item.id === id).map(item =>
      <Badge key={item.mode} tone={item.exposure === 'must' ? 'critical' : 'plain'}>{t(item.mode)} · {t(item.exposure)}</Badge>)}</div>
  </div>) : <p>{t('noLanes')}</p>}</div>
  const reportSummary = branch && <div className="takeaways">
    <article><div><h3>{t('impactSummary')}</h3><p>{oasis?.consensus[lang] ?? `${branch.summary[lang]} ${branch.assessment?.[lang] ?? ''}`}</p></div></article>
    <article><div><h3>{labels.delayBasis[lang]}</h3><p>{branch.delayBasis[lang]}</p></div></article>
    {branch.negotiation && <article><div><h3>{labels.settlement[lang]}</h3><p>{branch.negotiation.resolution[lang]}</p></div></article>}
  </div>

  const showPersona = (id: string) => {
    setFocusedPersona(id)
    setPersonaFilter('')
    setView('personas')
    requestAnimationFrame(() => {
      const card = document.getElementById('persona-' + id)
      card?.focus({ preventScroll: true })
      card?.scrollIntoView({ block: 'nearest' })
    })
  }
  const locateInGraph = (entityId: string) => {
    setFocusEntityId(entityId)
    setView('graph')
  }
  const startOasisSimulation = () => {
    setView('sim')
    run()
  }

  const askAgent = async (agentId: string, question: string) => {
    const q = question.trim()
    if (!q || !mirofishSimulationService.interrogateAgent) return
    setInterviewOpen(true)
    setInterviewAgentId(agentId)
    setInterviewQuestion(q)
    setInterviewBusy(true)
    try {
      const res = await mirofishSimulationService.interrogateAgent(state.simulation?.sessionId ?? 'demo', agentId, q)
      setInterviewAnswer(res.answer)
    } finally {
      setInterviewBusy(false)
    }
  }

  const nodeTypeById = new Map(state.ontology?.nodes.map(node => [node.id, node.type]) ?? [])
  const personaTypes = [...new Set(state.personas.map(persona => nodeTypeById.get(persona.entityId)).filter((type): type is EntityType => !!type))]
  const filteredPersonas = state.personas.filter(persona => !personaFilter || nodeTypeById.get(persona.entityId) === personaFilter)
  const enabledPersonas = state.personas.filter(persona => persona.enabled)
  const enabledCount = enabledPersonas.length
  const totalNodes = state.ontology?.nodes.length ?? 29
  const snapshotTag = state.personas[0]?.snapshotId ?? 'snap_22f33fa3e873'
  const promptVersion = state.personas[0]?.promptVersion ?? 'profile_prompt_v9'
  const busy = state.simulationStatus === 'loading'
  const resultMessage = state.simulationStatus === 'error' ? labels.failed[lang] : labels.loading[lang]
  const reportCaption = branch && <>{round?.window} · {simulationTracks[branch.track][lang]} · {labels.likelihood[lang]} {likelihoodLabels[branch.likelihood][lang]}</>

  const activeInterviewId = interviewAgentId || enabledPersonas[0]?.entityId || ''
  const filteredPosts = (oasis?.posts ?? []).filter(post =>
    (roundFilter === 'all' || post.round === roundFilter) &&
    (actionFilter === 'all' || post.actionType === actionFilter) &&
    (!authorFilter || post.authorId === authorFilter),
  )

  return <div className="stage-view">
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="live-dot" />MIROFISH · OASIS</div>
        <h1>{t('stage2')}</h1>
        <p>{p('按「知识图谱与本体 → 节点人设 → OASIS 社交模拟」顺序检查输入并运行多智能体群体推演。', 'Inspect the knowledge graph and node personas first, then launch the OASIS multi-agent social simulation.')[lang]}</p>
      </div>
      <div className="chip-row">
        <Badge tone="plain"><span className="code" title={state.ontology?.fictionalDisclaimer}>fictional=true · {snapshotTag} · {promptVersion}</span></Badge>
        <Badge tone="guarded"><GitFork size={14} />{labels.demo[lang]}</Badge>
      </div>
    </div>

    <div className="surface simulation-controls">
      <div className="control-row">
        <strong><Network size={16} />{t('selectedInputs')}</strong>
        <div className="chip-row">
          {eventStrip.map(event => <button key={event.id} title={event.title[lang]} onClick={() => toggleEvent(event.id)} className="chip">
            {event.title[lang]}<X size={12} />
          </button>)}
          <button className="text-button" onClick={() => go(1)}>{t('backToEvents')}<ArrowRight size={13} /></button>
        </div>
      </div>
      <div className="control-row simulation-status">
        {state.simulationStatus !== 'error' && <Badge tone={busy ? 'guarded' : 'good'}>
          {busy ? t('running') : t('completed')} {state.runProgress ?? rounds.length}/3 {t('rounds')}
        </Badge>}
        <button className="button primary" disabled={busy} onClick={startOasisSimulation}><Play size={14} />{t('run')}</button>
      </div>
      {state.runProgress !== null && <progress aria-label={t('running')} max={3} value={state.runProgress} />}
    </div>

    <div className={`impact-layout ${view === 'graph' ? 'graph-layout' : ''}`}>
      <div className="simulation-work">
        <Tabs value={view} onChange={setView} items={[
          { id: 'graph', label: <><Network size={15} />1. {t('ontology')}</> },
          { id: 'personas', label: <><Bot size={15} />2. {t('personas')} ({enabledCount})</> },
          { id: 'sim', label: <><MessageSquare size={15} />3. {t('simulation')}</> },
        ]} />
        {state.personasDirty && <div className="banner warning"><Settings2 size={15} />{t('personasDirty')}</div>}
        {state.simulationError && <div className="banner warning" role="alert" title={state.simulationError}>{labels.failed[lang]}</div>}

        {state.ontology && <div hidden={view !== 'graph'}>
          <OntologyNetwork graph={state.ontology} personas={state.personas} events={eventStrip} lang={lang} title={t('ontology')} openPersona={showPersona} focusEntityId={focusEntityId} />
          <div className="stage2-step-bar surface">
            <small>{p('确认图谱实体关系与暴露传导链后，进入下一步检查挂载的 Agent 人设。', 'After reviewing graph entities and exposure links, proceed to inspect attached Agent personas.')[lang]}</small>
            <button className="button primary" onClick={() => setView('personas')}>
              {p('下一步：查看节点人设', 'Next: Node personas')[lang]}<ArrowRight size={14} />
            </button>
          </div>
        </div>}

        {view === 'personas' && <>
          <div className="surface persona-toolbar">
            <div className="chip-row">
              <button className="chip" aria-pressed={!personaFilter} onClick={() => setPersonaFilter('')}>{t('all')}</button>
              {personaTypes.map(type => <button key={type} className="chip" aria-pressed={personaFilter === type}
                onClick={() => setPersonaFilter(current => current === type ? '' : type)}>
                {entityTypeLabels[type][lang]}
              </button>)}
            </div>
            <div className="chip-row">
              <small>{state.personas.length}/{totalNodes} {p('节点挂载 Agent (entity_types 过滤)', 'nodes with Agents (entity_types filter)')[lang]} · {enabledCount} {p('已启用', 'enabled')[lang]}</small>
              <button className="button primary" disabled={busy} onClick={startOasisSimulation}>
                <Play size={14} />{p('开始 OASIS 社交模拟', 'Start OASIS simulation')[lang]}
              </button>
            </div>
          </div>
          <div className="persona-grid">{filteredPersonas.map(persona =>
            <article id={'persona-' + persona.id} tabIndex={-1} className={`surface persona-card ${focusedPersona === persona.id ? 'focused' : ''}`} key={persona.id}>
              <div className="persona-top"><div><h3>{persona.role[lang]}</h3><small>{persona.organization[lang]}{persona.profession ? ` · ${persona.profession}` : ''}</small></div>
                <Toggle checked={persona.enabled} label={persona.role[lang]} onChange={() => updatePersona(persona.id, { enabled: !persona.enabled })} />
              </div>
              {(persona.entityKey || persona.mbti || persona.quality) && (
                <div className="chip-row persona-meta-chips">
                  {persona.entityKey && <Badge tone="plain"><span className="code">{persona.entityKey}</span></Badge>}
                  {persona.userName && <Badge tone="plain"><span className="code">@{persona.userName}</span></Badge>}
                  {persona.mbti && <Badge tone="guarded">{persona.mbti}</Badge>}
                  {persona.quality && (
                    <Badge tone={persona.quality.passed ? 'good' : 'critical'}>
                      Q {Math.round(persona.quality.score * 100)}%
                    </Badge>
                  )}
                  {persona.cacheHit !== undefined && (
                    <Badge tone="plain">{persona.cacheHit ? 'cache_hit' : 'generated'}</Badge>
                  )}
                </div>
              )}
              <label className="persona-stance"><span>{labels.stance[lang]}</span>
                <select value={persona.stance} onChange={event => updatePersona(persona.id, { stance: event.target.value as AgentStance })}>
                  {Object.entries(stanceLabels).map(([key, label]) => <option key={key} value={key}>{label[lang]}</option>)}
                </select>
              </label>
              {persona.scenarioOverlay && (
                <div className="chip-row persona-overlay-chips">
                  <Badge tone="plain">bias {persona.scenarioOverlay.sentiment_bias >= 0 ? '+' : ''}{persona.scenarioOverlay.sentiment_bias.toFixed(2)}</Badge>
                  <Badge tone="plain">activity {Math.round(persona.scenarioOverlay.activity_level * 100)}%</Badge>
                  <Badge tone="plain">hours {persona.scenarioOverlay.active_hours[0]}–{persona.scenarioOverlay.active_hours.at(-1)}h</Badge>
                </div>
              )}
              <section className="persona-history">
                <h4>{labels.history[lang]}</h4>
                {persona.bio && <p className="persona-bio">{persona.bio}</p>}
                <p>{lang === 'zh' && persona.personaText ? persona.personaText : persona.historicalBasis[lang]}</p>
              </section>
              {persona.resolvedEvidence && persona.resolvedEvidence.length > 0 && (
                <section className="persona-evidence">
                  <h4>{p('证据引用 (按 event_date 降序)', 'Evidence refs (by event_date desc)')[lang]}</h4>
                  <ul>
                    {persona.resolvedEvidence.map(ev => (
                      <li key={ev.ref}>
                        <span className="code">[E{ev.index}]</span> {ev.item.title} <small className="muted">({ev.item.event_date} · {ev.item.impact.severity})</small>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <PersonaList label={labels.redLines[lang]} items={persona.strategicRedLines} lang={lang} />
              <PersonaList label={labels.constraints[lang]} items={persona.constraints} lang={lang} />
              <PersonaList label={labels.actionSpace[lang]} items={persona.actionSpace} lang={lang} />
              <div className="persona-card-footer">
                <button className="text-button" onClick={() => locateInGraph(persona.entityId)}><MapPin size={14} />{p('在图谱中定位', 'Locate in graph')[lang]}</button>
              </div>
            </article>
          )}</div>
        </>}

        {view === 'sim' && (oasis ? <div className="oasis-canvas">
          <div className="surface oasis-header">
            <div className="oasis-header-top">
              <div>
                <strong><Users size={15} /> {p('OASIS 群体社交模拟流', 'OASIS Multi-Agent Social Simulation')[lang]}</strong>
                <small className="code">{oasis.simulationId} · {oasis.snapshotId} · {enabledCount} Agents · {oasis.posts.length} {p('条交互', 'posts')[lang]}</small>
              </div>
              <div className="chip-row">
                <button className="button" onClick={() => setView('personas')}><Bot size={14} />{p('调整人设', 'Edit personas')[lang]}</button>
              </div>
            </div>
            <div className="oasis-round-strip">
              {oasis.roundMetrics.map(metric => {
                const selectedRound = roundFilter === metric.round
                const total = Math.max(1, metric.postCount)
                return (
                  <button
                    key={metric.round}
                    className={`oasis-round-card ${selectedRound ? 'active' : ''}`}
                    onClick={() => {
                      const next = selectedRound ? 'all' : metric.round
                      setRoundFilter(next)
                      setBranch(`r${metric.round}-proactive`)
                    }}
                  >
                    <div className="oasis-round-head">
                      <span className="code">R{metric.round} · {metric.window}</span>
                      <Badge tone={metric.avgSentiment >= 0 ? 'good' : 'high'}>
                        {metric.avgSentiment >= 0 ? '+' : ''}{metric.avgSentiment.toFixed(2)}
                      </Badge>
                    </div>
                    <strong>{metric.title[lang]}</strong>
                    <small>{metric.headline[lang]}</small>
                    <div className="oasis-stance-bar" aria-label="stance distribution">
                      <span className="stance-supportive" style={{ width: `${(metric.stanceCounts.supportive / total) * 100}%` }} />
                      <span className="stance-neutral" style={{ width: `${(metric.stanceCounts.neutral / total) * 100}%` }} />
                      <span className="stance-opposing" style={{ width: `${(metric.stanceCounts.opposing / total) * 100}%` }} />
                      <span className="stance-observer" style={{ width: `${(metric.stanceCounts.observer / total) * 100}%` }} />
                    </div>
                  </button>
                )
              })}
            </div>
            <div className="oasis-consensus">
              <Badge tone="good">{labels.settlement[lang]}</Badge>
              <p>{oasis.consensus[lang]}</p>
            </div>
          </div>

          {interviewOpen && (
            <div className="surface oasis-interview">
              <div className="oasis-interview-head">
                <strong><Bot size={15} /> {p('Agent 实时访谈', 'Agent Live Interview')[lang]}</strong>
                <div className="chip-row">
                  <select aria-label={p('选择访谈 Agent', 'Select agent')[lang]} value={activeInterviewId} onChange={e => setInterviewAgentId(e.target.value)}>
                    {enabledPersonas.map(persona => (
                      <option key={persona.entityId} value={persona.entityId}>
                        {persona.role[lang]} (@{persona.userName ?? persona.id})
                      </option>
                    ))}
                  </select>
                  <button className="icon-button mini" aria-label={t('close')} onClick={() => setInterviewOpen(false)}><X size={14} /></button>
                </div>
              </div>
              <div className="chip-row">
                {[
                  p('你的战略红线和否决条件是什么？', 'What are your red lines and veto conditions?'),
                  p('当前情景下你建议执行什么预案动作？', 'What action do you recommend under this scenario?'),
                  p('总结你在本轮博弈中的立场依据。', 'Summarize your stance and evidence basis.'),
                ].map(preset => (
                  <button key={preset.en} className="chip" onClick={() => void askAgent(activeInterviewId, preset[lang])}>
                    {preset[lang]}
                  </button>
                ))}
              </div>
              <form className="oasis-interview-form" onSubmit={e => { e.preventDefault(); void askAgent(activeInterviewId, interviewQuestion) }}>
                <input
                  type="text"
                  value={interviewQuestion}
                  onChange={e => setInterviewQuestion(e.target.value)}
                  placeholder={p('向选中的供应链 Agent 提问…', 'Ask the selected supply-chain Agent…')[lang]}
                />
                <button className="button primary" type="submit" disabled={interviewBusy || !interviewQuestion.trim()}>
                  <Send size={14} />{interviewBusy ? p('思考中…', 'Asking…')[lang] : t('send')}
                </button>
              </form>
              {interviewAnswer && <div className="oasis-interview-answer">{interviewAnswer[lang]}</div>}
            </div>
          )}

          <div className="surface oasis-filter-bar">
            <div className="chip-row">
              {roundFilter !== 'all' && (
                <button className="chip" onClick={() => setRoundFilter('all')}>{p('全部轮次', 'All rounds')[lang]}</button>
              )}
              {(['post', 'reply', 'endorse', 'veto'] as OasisActionType[]).map(act => (
                <button key={act} className="chip" aria-pressed={actionFilter === act} onClick={() => setActionFilter(c => c === act ? 'all' : act)}>
                  {actionLabels[act][lang]}
                </button>
              ))}
            </div>
            <div className="chip-row">
              <select aria-label={p('按 Agent 筛选', 'Filter by agent')[lang]} value={authorFilter} onChange={e => setAuthorFilter(e.target.value)}>
                <option value="">{p('全部 Agent', 'All Agents')[lang]}</option>
                {enabledPersonas.map(persona => (
                  <option key={persona.entityId} value={persona.entityId}>@{persona.userName ?? persona.id} · {persona.role[lang]}</option>
                ))}
              </select>
              <button className="button" aria-pressed={interviewOpen} onClick={() => setInterviewOpen(open => !open)}>
                <Bot size={14} />{p('采访 Agent', 'Ask Agent')[lang]}
              </button>
            </div>
          </div>

          <div className="oasis-feed">
            {filteredPosts.map(post => <OasisPostCard key={post.id} post={post} lang={lang} onInterview={() => void askAgent(post.authorId, p('你的战略红线和否决条件是什么？', 'What are your red lines and veto conditions?')[lang])} onOpenPersona={() => showPersona(post.authorId)} />)}
          </div>
        </div> : <p className="surface simulation-message" role="status">{resultMessage}</p>)}

        {view !== 'sim' && !state.ontology && <p className="surface simulation-message" role="status">{resultMessage}</p>}
      </div>

      <aside className="surface impact-report">
        <div className="section-head"><div className="section-title"><span className="section-icon"><FileText size={16} /></span>
          <div><h2>{t('impactReport')}</h2>{branch && <small>{reportCaption}</small>}</div>
        </div></div>
        <div className="report-body">
          <Tabs className="compact" value={reportTab} onChange={setReportTab} items={[
            { id: 'summary', label: t('impactSummary') }, { id: 'lanes', label: p('受影响线路', 'Lanes')[lang] }, { id: 'warehouses', label: p('库存水位', 'Inventory')[lang] },
          ]} />
          {reportTab === 'lanes' ? reportLanes : branch ? reportTab === 'summary' ? <>{reportMetrics}{reportSummary}</> : reportWarehouses
            : <p className="muted">{resultMessage}</p>}
        </div>
        <div className="report-footer">
          <button className="button" disabled={!branch} onClick={() => setOpenReport(true)}><FileText size={15} />{t('fullReport')}</button>
          <button className="button primary" onClick={() => go(3)} disabled={!eventStrip.length}>{p('进入预案模拟及推演', 'Open Decision Lab')[lang]}<ArrowRight size={15} /></button>
        </div>
      </aside>
    </div>

    {openReport && branch && <Modal title={t('impactReport')} close={() => setOpenReport(false)} t={t}>
      <div className="printable"><div className="chip-row"><Badge tone={tones[branch.track]}>{reportCaption}</Badge>
        {eventStrip.map(event => <Badge key={event.id}>{event.title[lang]}</Badge>)}
      </div>{reportMetrics}{reportSummary}<h3>{labels.water[lang]}</h3>{reportWarehouses}<h3>{t('laneImpact')}</h3>{reportLanes}</div>
      <button className="button print-action" onClick={() => window.print()}><Printer size={15} />{t('print')}</button>
    </Modal>}
  </div>
}

function OasisPostCard({ post, lang, onInterview, onOpenPersona }: {
  post: OasisPost; lang: AppState['language']; onInterview: () => void; onOpenPersona: () => void
}) {
  return (
    <article className={`surface oasis-post action-${post.actionType}`}>
      <div className="oasis-post-head">
        <div className="oasis-post-author">
          <button className="text-button oasis-author-btn" onClick={onOpenPersona}>
            <strong>{post.authorName[lang]}</strong>
          </button>
          <small className="code">@{post.userName}</small>
        </div>
        <div className="chip-row">
          <Badge tone={actionTones[post.actionType]}>{actionLabels[post.actionType][lang]}</Badge>
          <Badge tone={stanceTones[post.stance]}>{post.stance}</Badge>
          <small className="code">{post.timestamp}</small>
        </div>
      </div>
      {post.replyToUserName && (
        <div className="oasis-reply-pill code">↳ {p('回复', 'Replying to')[lang]} @{post.replyToUserName}</div>
      )}
      <p className="oasis-post-body">{post.content[lang]}</p>
      <div className="oasis-post-footer">
        <div className="chip-row">
          {post.evidenceTags.map(tag => <Badge key={tag} tone="guarded"><span className="code">{tag}</span></Badge>)}
          {post.hashtags.map(tag => <span key={tag} className="oasis-hashtag code">{tag}</span>)}
        </div>
        <div className="oasis-post-metrics">
          <span><Heart size={13} /> {post.likes}</span>
          <span><Repeat2 size={13} /> {post.reposts}</span>
          <button className="text-button" onClick={onInterview}>{p('采访', 'Ask')[lang]}</button>
        </div>
      </div>
    </article>
  )
}

function PersonaList({ label, items, lang }: { label: string; items: Localized[]; lang: AppState['language'] }) {
  return <section><h4>{label}</h4><ul>{items.map(item => <li key={item.en}>{item[lang]}</li>)}</ul></section>
}
