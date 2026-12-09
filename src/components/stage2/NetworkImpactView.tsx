import { useState } from 'react'
import { ArrowRight, Bot, Box, ChevronDown, Clock, FileText, GitFork, MapPin, Network, Play, Printer, Route, Settings2, TrendingUp, X } from 'lucide-react'
import { laneLabel, uniqueLanes } from '../../data/demoScenario'
import { deriveSelectedImpacts } from '../../services/riskIntelligenceService'
import { activeBranch, entityTypeLabels, formatDelay, inventoryLabels, likelihoodLabels, pressureLabels, simulationTracks, stanceLabels } from '../../services/simulationContext'
import { pair as p, translator } from '../../i18n'
import type { AgentPersona, AgentStance, AppState, EntityType, Localized, SimulationBranch, SimulationTrack, Stage } from '../../types'
import { Badge, Metric, Modal, Tabs, Toggle } from '../ui'
import { OntologyNetwork } from './OntologyNetwork'

const tracks = Object.keys(simulationTracks) as SimulationTrack[]
const tones = { baseline: 'guarded', proactive: 'good', compound: 'critical' }
const levelTones = { low: 'good', medium: 'high', high: 'critical', extreme: 'critical' }
const inventoryTones = { healthy: 'good', warning: 'high', redline: 'critical' }
const labels = {
  likelihood: p('可能性', 'Likelihood'), leadTime: p('时效影响', 'Lead-time impact'),
  pressure: p('成本压力', 'Cost pressure'), water: p('库存水位', 'Inventory levels'),
  delayBasis: p('时效依据', 'Lead-time basis'), history: p('画像依据', 'Historical basis'),
  redLines: p('战略底线', 'Strategic red lines'), constraints: p('现实约束', 'Operating constraints'),
  actionSpace: p('行动空间', 'Action space'), stance: p('决策倾向', 'Decision stance'),
  redLine: p('触发底线', 'Red line'), constraint: p('执行约束', 'Constraint'),
  details: p('多方行动与妥协', 'Actions & trade-offs'), conflict: p('博弈冲突', 'Conflict'), settlement: p('妥协结果', 'Resolution'),
  noDecisions: p('本轮没有参与方采取行动。', 'No participating agents took action in this round.'),
  loading: p('正在准备推演结果…', 'Preparing simulation results…'),
  failed: p('推演服务暂不可用，请重试。', 'Simulation service is unavailable. Try again.'),
  demo: p('情景估算', 'Scenario estimates'),
}
type PersonaEdit = Partial<Pick<AgentPersona, 'stance' | 'enabled'>>

export function NetworkImpactView({state, go, toggleEvent, run, setBranch, updatePersona}: {
  state: AppState; go: (stage: Stage) => void; toggleEvent: (id: string) => void; run: () => void;
  setBranch: (id: string) => void; updatePersona: (id: string, patch: PersonaEdit) => void
}) {
  const t = translator(state.language)
  const lang = state.language
  const [view, setView] = useState<'sim' | 'graph' | 'personas'>('sim')
  const [reportTab, setReportTab] = useState<'summary' | 'lanes' | 'warehouses'>('summary')
  const [openReport, setOpenReport] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [focusedPersona, setFocusedPersona] = useState<string | null>(null)
  const [focusEntityId, setFocusEntityId] = useState<string | null>(null)
  const [personaFilter, setPersonaFilter] = useState<EntityType | ''>('')
  const branch = activeBranch(state.simulation, state.branchId)
  const rounds = state.simulation?.rounds ?? []
  const round = rounds.find(item => item.branches.some(candidate => candidate.id === branch?.id))
  const expandedRound = rounds.find(item => item.branches.some(candidate => candidate.id === expandedId))
  const expandedBranch = expandedRound?.branches.find(candidate => candidate.id === expandedId)
  const eventStrip = state.events.filter(event => state.selectedEventIds.includes(event.id))
  const impacts = deriveSelectedImpacts(state.events, state.selectedEventIds)
  const laneIds = uniqueLanes(impacts)
  const atRisk = branch?.warehouses.filter(item => item.level !== 'healthy') ?? []
  const reportMetrics = branch && <div className="report-metrics">
    <Metric label={t('laneImpact')} value={laneIds.length} icon={<Route size={15}/>} tone="guarded"/>
    <Metric label={labels.leadTime[lang]} value={formatDelay(branch.delayDays, lang)} icon={<Clock size={15}/>} tone="high"/>
    <Metric label={t('atRisk')} value={atRisk.length} icon={<Box size={15}/>} tone="critical"/>
    <Metric label={labels.pressure[lang]} value={pressureLabels[branch.costPressure][lang]} icon={<TrendingUp size={15}/>} tone={levelTones[branch.costPressure]}/>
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
    <article><div><h3>{t('impactSummary')}</h3><p>{branch.summary[lang]} {branch.assessment?.[lang]}</p></div></article>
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
  const nodeTypeById = new Map(state.ontology?.nodes.map(node => [node.id, node.type]) ?? [])
  const personaTypes = [...new Set(state.personas.map(persona => nodeTypeById.get(persona.entityId)).filter((type): type is EntityType => !!type))]
  const filteredPersonas = state.personas.filter(persona => !personaFilter || nodeTypeById.get(persona.entityId) === personaFilter)
  const enabledCount = state.personas.filter(persona => persona.enabled).length
  const busy = state.simulationStatus === 'loading'
  const resultMessage = state.simulationStatus === 'error' ? labels.failed[lang] : labels.loading[lang]
  const reportCaption = branch && <>{round?.window} · {simulationTracks[branch.track][lang]} · {labels.likelihood[lang]} {likelihoodLabels[branch.likelihood][lang]}</>

  return <div className="stage-view">
    <div className="page-heading"><div><div className="eyebrow"><span className="live-dot"/>MIROFISH</div><h1>{t('stage2')}</h1>
      <p>{p('以外部事件、业务实体关系与节点画像推演三轮供应网络演化。', 'Explore three rounds of supply network disruption using events, business relationships, and node personas.')[lang]}</p>
    </div><Badge tone="guarded"><GitFork size={14}/>{labels.demo[lang]}</Badge></div>
    <div className="surface simulation-controls">
      <div className="control-row"><strong><Network size={16}/>{t('selectedInputs')}</strong><div className="chip-row">
        {eventStrip.map(event => <button key={event.id} title={event.title[lang]} onClick={() => toggleEvent(event.id)} className="chip">
          {event.title[lang]}<X size={12}/>
        </button>)}
        <button className="text-button" onClick={() => go(1)}>{t('backToEvents')}<ArrowRight size={13}/></button>
      </div></div>
      <div className="control-row simulation-status">
        {state.simulationStatus !== 'error' && <Badge tone={busy ? 'guarded' : 'good'}>
          {busy ? t('running') : t('completed')} {state.runProgress ?? rounds.length}/3 {t('rounds')}
        </Badge>}
        <button className="button primary" disabled={busy} onClick={run}><Play size={14}/>{t('run')}</button>
      </div>
      {state.runProgress !== null && <progress aria-label={t('running')} max={3} value={state.runProgress}/>}
    </div>
    <div className={`impact-layout ${view === 'graph' ? 'graph-layout' : ''}`}>
      <div className="simulation-work">
        <Tabs value={view} onChange={setView} items={[
          {id:'sim',label:<><GitFork size={15}/>{t('simulation')}</>},
          {id:'graph',label:<><Network size={15}/>{t('ontology')}</>},
          {id:'personas',label:<><Bot size={15}/>{t('personas')}</>},
        ]}/>
        {state.personasDirty && <div className="banner warning"><Settings2 size={15}/>{t('personasDirty')}</div>}
        {state.simulationError && <div className="banner warning" role="alert" title={state.simulationError}>{labels.failed[lang]}</div>}
        {view === 'sim' && (rounds.length ? <div className="round-board surface">
          <div className="round-headings">{rounds.map(item => <div key={item.round}>
            <span className="code">{item.window}</span><h3>{item.title[lang]}</h3>
          </div>)}</div>
          {tracks.map(track => <section key={track} className="track">
            <h2 className="track-title"><Badge tone={tones[track]}>{simulationTracks[track][lang]}</Badge></h2>
            <div className="branch-row">{rounds.flatMap(item => item.branches.filter(candidate => candidate.track === track)).map(candidate =>
              <BranchCard key={candidate.id} branch={candidate} lang={lang} active={candidate.id === branch?.id}
                expanded={expandedId === candidate.id} select={() => setBranch(candidate.id)} toggle={() => {
                  setExpandedId(current => current === candidate.id ? null : candidate.id)
                  setBranch(candidate.id)
                }}/>
            )}</div>
            {expandedBranch?.track === track && <BranchDetails branch={expandedBranch} window={expandedRound?.window} lang={lang}/>}
          </section>)}
        </div> : <p className="surface simulation-message" role="status">{resultMessage}</p>)}
        {state.ontology && <div hidden={view !== 'graph'}>
          <OntologyNetwork graph={state.ontology} personas={state.personas} events={eventStrip} lang={lang} title={t('ontology')} openPersona={showPersona} focusEntityId={focusEntityId}/>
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
            <small>{state.personas.length} {p('个图谱节点人设', 'ontology node personas')[lang]} · {enabledCount} {p('已启用', 'enabled')[lang]}</small>
          </div>
          <div className="persona-grid">{filteredPersonas.map(persona =>
            <article id={'persona-' + persona.id} tabIndex={-1} className={`surface persona-card ${focusedPersona === persona.id ? 'focused' : ''}`} key={persona.id}>
              <div className="persona-top"><div><h3>{persona.role[lang]}</h3><small>{persona.organization[lang]}</small></div>
                <Toggle checked={persona.enabled} label={persona.role[lang]} onChange={() => updatePersona(persona.id, {enabled: !persona.enabled})}/>
              </div>
              <label className="persona-stance"><span>{labels.stance[lang]}</span>
                <select value={persona.stance} onChange={event => updatePersona(persona.id, {stance: event.target.value as AgentStance})}>
                  {Object.entries(stanceLabels).map(([key, label]) => <option key={key} value={key}>{label[lang]}</option>)}
                </select>
              </label>
              <section className="persona-history"><h4>{labels.history[lang]}</h4><p>{persona.historicalBasis[lang]}</p></section>
              <PersonaList label={labels.redLines[lang]} items={persona.strategicRedLines} lang={lang}/>
              <PersonaList label={labels.constraints[lang]} items={persona.constraints} lang={lang}/>
              <PersonaList label={labels.actionSpace[lang]} items={persona.actionSpace} lang={lang}/>
              <div className="persona-card-footer">
                <button className="text-button" onClick={() => locateInGraph(persona.entityId)}><MapPin size={14}/>{p('在图谱中定位', 'Locate in graph')[lang]}</button>
              </div>
            </article>
          )}</div>
        </>}
        {view !== 'sim' && !state.ontology && <p className="surface simulation-message" role="status">{resultMessage}</p>}
      </div>
      <aside className="surface impact-report">
        <div className="section-head"><div className="section-title"><span className="section-icon"><FileText size={16}/></span>
          <div><h2>{t('impactReport')}</h2>{branch && <small>{reportCaption}</small>}</div>
        </div></div>
        <div className="report-body">
          <Tabs className="compact" value={reportTab} onChange={setReportTab} items={[
            {id:'summary',label:t('impactSummary')},{id:'lanes',label:p('受影响线路', 'Lanes')[lang]},{id:'warehouses',label:p('库存水位', 'Inventory')[lang]},
          ]}/>
          {reportTab === 'lanes' ? reportLanes : branch ? reportTab === 'summary' ? <>{reportMetrics}{reportSummary}</> : reportWarehouses
            : <p className="muted">{resultMessage}</p>}
        </div>
        <div className="report-footer">
          <button className="button" disabled={!branch} onClick={() => setOpenReport(true)}><FileText size={15}/>{t('fullReport')}</button>
          <button className="button primary" onClick={() => go(3)} disabled={!eventStrip.length}>{p('进入预案模拟及推演', 'Open Decision Lab')[lang]}<ArrowRight size={15}/></button>
        </div>
      </aside>
    </div>
    {openReport && branch && <Modal title={t('impactReport')} close={() => setOpenReport(false)} t={t}>
      <div className="printable"><div className="chip-row"><Badge tone={tones[branch.track]}>{reportCaption}</Badge>
        {eventStrip.map(event => <Badge key={event.id}>{event.title[lang]}</Badge>)}
      </div>{reportMetrics}{reportSummary}<h3>{labels.water[lang]}</h3>{reportWarehouses}<h3>{t('laneImpact')}</h3>{reportLanes}</div>
      <button className="button print-action" onClick={() => window.print()}><Printer size={15}/>{t('print')}</button>
    </Modal>}
  </div>
}

function PersonaList({ label, items, lang }: { label: string; items: Localized[]; lang: AppState['language'] }) {
  return <section><h4>{label}</h4><ul>{items.map(item => <li key={item.en}>{item[lang]}</li>)}</ul></section>
}

function BranchCard({ branch, lang, active, expanded, select, toggle }: {
  branch: SimulationBranch; lang: AppState['language']; active: boolean; expanded: boolean; select: () => void; toggle: () => void
}) {
  return <article className={`branch-card tone-${tones[branch.track]} ${active ? 'active' : ''}`}>
    <button className="branch-select" aria-pressed={active} onClick={select}>
      <div><Badge tone={tones[branch.track]}>{labels.likelihood[lang]} · {likelihoodLabels[branch.likelihood][lang]}</Badge>
        <strong>{formatDelay(branch.delayDays, lang)}</strong></div>
      <p>{branch.summary[lang]}</p>
      <small>{labels.pressure[lang]} · {pressureLabels[branch.costPressure][lang]}</small>
    </button>
    <button className="branch-expand" aria-expanded={expanded} aria-controls={expanded ? 'actions-' + branch.id : undefined} onClick={toggle}>
      {labels.details[lang]}<ChevronDown size={15}/>
    </button>
  </article>
}

function BranchDetails({ branch, window, lang }: { branch: SimulationBranch; window?: string; lang: AppState['language'] }) {
  const titleId = 'actions-title-' + branch.id
  return <section id={'actions-' + branch.id} aria-labelledby={titleId} className={`branch-details tone-${tones[branch.track]}`}>
    <header><h3 id={titleId}>{window} · {labels.details[lang]}</h3>
      {branch.assessment && <p>{branch.assessment[lang]}</p>}
    </header>
      <div className="branch-decision-list">
        {!branch.decisions.length && <p>{labels.noDecisions[lang]}</p>}
        {branch.decisions.map(decision => <section key={decision.personaId}>
          <h4>{decision.role[lang]}</h4><p>{decision.action[lang]}</p>
          <dl><div><dt>{labels.redLine[lang]}</dt><dd>{decision.redLine[lang]}</dd></div>
            <div><dt>{labels.constraint[lang]}</dt><dd>{decision.constraint[lang]}</dd></div></dl>
        </section>)}
      </div>
    {branch.negotiation && <div className="branch-negotiation">
      <section><h4>{labels.conflict[lang]}</h4><p>{branch.negotiation.conflict[lang]}</p></section>
      <section><h4>{labels.settlement[lang]}</h4><p>{branch.negotiation.resolution[lang]}</p></section>
    </div>}
  </section>
}
