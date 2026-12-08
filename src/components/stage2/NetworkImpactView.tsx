import { useState } from 'react'
import { ArrowRight, Box, ChevronDown, CircleDollarSign, Clock, FileText, GitFork, Network, Play, Printer, Route, Settings2, Users, X } from 'lucide-react'
import { anchors, edges, laneLabel, nodes, uniqueLanes, warehouses } from '../../data/demoScenario'
import { deriveSelectedImpacts } from '../../services/riskIntelligenceService'
import { pair, translator } from '../../i18n'
import type { AgentPersona, AppState, SimulationBranch, Stage } from '../../types'
import { Badge, Metric, Modal, Tabs, Toggle } from '../ui'

const tracks = ['mostLikely','strategic','tail'] as const
const tones = ['good','high','critical']
const layers = ['origins','departures','bottlenecks','warehouses'] as const
const coord = (id:string) => {
  const node=nodes.find(item=>item.id===id)!
  return [92+node.layer*186,78+nodes.filter(item=>item.layer===node.layer).indexOf(node)*51]
}
const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0})

export function NetworkImpactView({state,go,toggleEvent,run,setBranch,updatePersona}:{
  state:AppState;go:(stage:Stage)=>void;toggleEvent:(id:string)=>void;run:()=>void;setBranch:(id:string)=>void;updatePersona:(id:string,patch:Partial<AgentPersona>)=>void
}) {
  const t=translator(state.language)
  const lang=state.language
  const [view,setView]=useState<'sim'|'graph'|'personas'>('sim')
  const [reportTab,setReportTab]=useState<'summary'|'lanes'|'warehouses'>('summary')
  const [openReport,setOpenReport]=useState(false)
  const [nodeId,setNodeId]=useState('city:AEDXB')
  const allBranches=state.simulation.flatMap(round=>round.branches)
  const branch=allBranches.find(item=>item.id===state.branchId)??state.simulation[2].branches[0]
  const impacts=deriveSelectedImpacts(state.events,state.selectedEventIds)
  const laneIds=uniqueLanes(impacts)
  const atRisk=warehouses.filter(item=>branch.dos[item.id]<item.safetyStock!)
  const maxDelay=Math.max(0,...allBranches.filter(item=>item.track===branch.track).map(item=>item.delay))
  const node=nodes.find(item=>item.id===nodeId)!
  const eventStrip=state.events.filter(event=>state.selectedEventIds.includes(event.id))
  const takeaways=[
    {key:'turn',text:state.selectedEventIds.length?branch.summary:pair('请选择事件以生成转折点。','Select event inputs to generate a turning point.')},
    {key:'reroute',text:state.selectedEventIds.length?pair(`优先复核 ${laneIds.length} 条暴露线路，针对性预留接驳和补货舱位。`,`Review ${laneIds.length} exposed lanes and reserve relay and replenishment capacity where needed.`):pair('下游线路保持基线。','Downstream lanes remain at baseline.')},
    {key:'residual',text:pair(`${atRisk.length} 座仓低于安全库存，需监控在途到货。`,`${atRisk.length} warehouses fall below safety stock. Monitor inbound arrivals.`)},
  ] as const
  const reportMetrics=<div className="report-metrics"><Metric label={t('laneImpact')} value={laneIds.length} icon={<Route size={15}/>} tone="guarded"/><Metric label={t('maxDelay')} value={`${maxDelay}${t('days')}`} icon={<Clock size={15}/>} tone="high"/><Metric label={t('atRisk')} value={atRisk.length} icon={<Box size={15}/>} tone="critical"/><Metric label={t('extraCost')} value={money.format(branch.cost)} icon={<CircleDollarSign size={15}/>} tone="good"/></div>
  const reportWarehouses=<div className="report-list">{warehouses.map(w=><div key={w.id}><div><strong>{anchors[w.anchor].name[lang]}</strong><small>{t('safety')} {w.safetyStock} DOS</small></div><Badge tone={branch.dos[w.id]<w.safetyStock!?'critical':'good'}>{branch.dos[w.id]} DOS</Badge></div>)}</div>
  const reportLanes=<div className="report-list">{laneIds.length?laneIds.map(id=><div key={id}><div><strong className="code">{id}</strong><small>{laneLabel(id,lang)}</small></div><div className="chip-row">{impacts.filter(item=>item.id===id).map(item=><Badge key={item.mode} tone={item.exposure==='must'?'critical':'plain'}>{t(item.mode)} · {t(item.exposure)}</Badge>)}</div></div>):<p>{t('noLanes')}</p>}</div>
  const reportSummary=<div className="takeaways">{takeaways.map(({key,text},index)=><article key={key}><span className="code">0{index+1}</span><div><h3>{t(key)}</h3><p>{text[lang]}</p></div></article>)}</div>
  return <div className="stage-view">
    <div className="page-heading"><div><div className="eyebrow"><span className="live-dot"/>MIROFISH</div><h1>{t('stage2')}</h1><p>{pair('将外部事件、仓网拓扑与节点人设汇入三轮分支推演。','Simulate three rounds of disruption using event inputs, network topology, and agent personas.')[lang]}</p></div><Badge tone="guarded"><GitFork size={14}/> {t('estimated')}</Badge></div>
    <div className="surface simulation-controls">
      <div className="control-row"><strong><Network size={16}/>{t('selectedInputs')}</strong><div className="chip-row">{eventStrip.map(event=><button key={event.id} title={event.title[lang]} onClick={()=>toggleEvent(event.id)} className="chip code">{event.id}<X size={12}/></button>)}
        <button className="text-button" onClick={()=>go(1)}>{t('backToEvents')} <ArrowRight size={13}/></button></div></div>
      <div className="control-row simulation-status"><span className="code">2026-12-08 · Round 0</span><Badge tone={state.runProgress===null?'good':'guarded'}>{t(state.runProgress===null?'completed':'running')} {state.runProgress??state.simulation.length}/3 {t('rounds')} · {state.personas.filter(p=>p.enabled).length} {t('agents')}</Badge><button className="button primary" disabled={state.runProgress!==null||!state.selectedEventIds.length} onClick={run}><Play size={14}/>{t('run')}</button></div>
      {state.runProgress!==null&&<progress aria-label={t('running')} max={3} value={state.runProgress}/>}
    </div>
    <div className="impact-layout">
      <div className="simulation-work">
        <Tabs value={view} onChange={setView} items={[{id:'sim',label:<><GitFork size={15}/>{t('simulation')}</>},{id:'graph',label:<><Network size={15}/>{t('ontology')}</>},{id:'personas',label:<><Users size={15}/>{t('personas')}</>}]}/>
        {state.personasDirty&&<div className="banner warning"><Settings2 size={15}/>{t('personasDirty')}</div>}
        {view==='sim'&&<div className="round-board surface">
          <div className="round-headings">{state.simulation.map((round,index)=><div key={round.round}><span className="code">ROUND 0{round.round} · {round.window}</span><h3>{round.title[lang]}</h3>{index<2&&<small className="round-actions"><Users size={12}/>{t('actions')} <ArrowRight size={11}/></small>}</div>)}</div>
          {tracks.map((track,index)=><section key={track} className="track">
            <div className="track-title"><Badge tone={tones[index]}>{t(track)}</Badge><span className="code">{state.simulation[2].branches[index].probability}%</span></div>
            <div className="branch-row">
              <svg viewBox="0 0 900 90" preserveAspectRatio="none" className="branch-links" aria-hidden="true"><path d="M260 48C280 48 300 24 322 48M570 48C590 48 610 24 635 48"/></svg>
              {state.simulation.map(round=><BranchCard key={round.round} branch={round.branches[index]} lang={lang} personas={state.personas} active={branch.id===round.branches[index].id} select={()=>setBranch(round.branches[index].id)}/>)}
            </div>
          </section>)}
        </div>}
        {view==='graph'&&<section className="surface ontology-panel">
          <div className="section-head"><h2>{t('ontology')}</h2><Badge>{nodes.length} {pair('实体','entities')[lang]} · {edges.length} {pair('关系','links')[lang]}</Badge></div>
          <svg className="ontology-graph" viewBox="0 0 744 358" aria-label={t('ontology')}>
            {layers.map((layer,index)=><g key={layer}><rect x={index*186+7} y={9} width={170} height={339} rx={11}/><text className="ontology-label" x={index*186+92} y={34}>{t(layer)}</text></g>)}
            {edges.map(edge=>{const [x,y]=coord(edge.source);const [tx,ty]=coord(edge.target);return <path key={edge.source+edge.target} className={nodeId===edge.source||nodeId===edge.target?'linked':''} d={`M${x+63},${y} C${x+104},${y} ${tx-104},${ty} ${tx-63},${ty}`}/>})}
            {nodes.map(item=>{const [x,y]=coord(item.id);return <g key={item.id} role="button" tabIndex={0} aria-label={anchors[item.anchor].name[lang]} aria-pressed={nodeId===item.id} className={`ontology-node tone-${item.exposure>80?'critical':item.exposure>60?'high':'guarded'} ${nodeId===item.id?'active':''}`} transform={`translate(${x},${y})`} onClick={()=>setNodeId(item.id)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setNodeId(item.id)}}}>
              <rect x={-62} y={-15} width={124} height={30} rx={6}/><circle cx={-53} cy={0} r={3}/><text x={6} y={4}>{anchors[item.anchor].name[lang].replace('Strait of ','').replace(' airspace',' FIR').slice(0,19)}</text>
            </g>})}
          </svg>
          <div className="ontology-inspector"><div className="section-title"><span className="section-icon"><Box size={16}/></span><div><h3>{anchors[node.anchor].name[lang]}</h3><small className="code">{node.anchor}</small></div></div><dl>
            <div><dt>{t('entityType')}</dt><dd>{t(layers[node.layer])}</dd></div><div><dt>{t('code')}</dt><dd className="code">{String(Object.values(anchors[node.anchor].codes)[0]??node.id.split(':')[1])}</dd></div>
            <div><dt>{t('inventory')}</dt><dd>{node.dos??'–'}</dd></div><div><dt>{t('safety')}</dt><dd>{node.safetyStock??'–'}</dd></div><div><dt>{t('outbound')}</dt><dd>{node.dailyOutbound??'–'}</dd></div><div><dt>{t('exposure')}</dt><dd>{node.exposure}%</dd></div>
          </dl><div className="chip-row"><strong>{t('laneImpact')}</strong>{[...new Set(edges.filter(edge=>edge.source===node.id||edge.target===node.id).flatMap(edge=>edge.lanes))].filter(id=>laneIds.includes(id)).map(id=><Badge key={id}><span className="code">{id}</span></Badge>)}</div></div>
        </section>}
        {view==='personas'&&<div className="persona-grid">{state.personas.map(persona=><article className="surface persona-card" key={persona.id}><div className="persona-top"><div className="section-title"><span className="section-icon"><Users size={16}/></span><h3>{persona.role[lang]}</h3></div><Toggle checked={persona.enabled} label={persona.role[lang]} onChange={()=>updatePersona(persona.id,{enabled:!persona.enabled})}/></div><p>{persona.mandate[lang]}</p>
          <label className="slider-label"><span>{t('riskAppetite')}<strong className="tnum">{persona.riskAppetite}</strong></span><input type="range" min="0" max="100" value={persona.riskAppetite} onChange={event=>updatePersona(persona.id,{riskAppetite:Number(event.target.value)})}/><small><span>{t('conservative')}</span><span>{t('aggressive')}</span></small></label>
          <label className="slider-label"><span>{t('priority')}<strong className="tnum">{persona.priority}%</strong></span><input type="range" min="0" max="100" value={persona.priority} onChange={event=>updatePersona(persona.id,{priority:Number(event.target.value)})}/></label>
        </article>)}</div>}
      </div>
      <aside className="surface impact-report"><div className="section-head"><div className="section-title"><span className="section-icon"><FileText size={16}/></span><div><h2>{t('impactReport')}</h2><small>{t(tracks[branch.track])} · {branch.probability}%</small></div></div></div>
        <div className="report-body"><Tabs className="compact" value={reportTab} onChange={setReportTab} items={[{id:'summary',label:t('impactSummary')},{id:'lanes',label:t('laneImpact')},{id:'warehouses',label:t('warehouseWater')}]}/>{reportTab==='summary'&&<>{reportMetrics}{reportSummary}</>}{reportTab==='lanes'&&reportLanes}{reportTab==='warehouses'&&reportWarehouses}</div>
        <div className="report-footer"><button className="button" onClick={()=>setOpenReport(true)}><FileText size={15}/>{t('fullReport')}</button><button className="button primary" onClick={()=>go(3)} disabled={!state.selectedEventIds.length}>{t('enterLab')} <ArrowRight size={15}/></button></div>
      </aside>
    </div>
    {openReport&&<Modal title={t('impactReport')} close={()=>setOpenReport(false)} t={t}><div className="printable"><div className="chip-row"><Badge tone={tones[branch.track]}>{t(tracks[branch.track])} · {branch.probability}%</Badge>{state.selectedEventIds.map(id=><Badge key={id}><span className="code">{id}</span></Badge>)}</div>{reportMetrics}{reportSummary}<h3>{t('warehouseWater')}</h3>{reportWarehouses}<h3>{t('laneImpact')}</h3>{reportLanes}</div><button className="button print-action" onClick={()=>window.print()}><Printer size={15}/>{t('print')}</button></Modal>}
  </div>
}

function BranchCard({branch,lang,personas,active,select}:{
  branch:SimulationBranch;lang:AppState['language'];personas:AgentPersona[];active:boolean;select:()=>void
}) {
  const t=translator(lang)
  return <article className={`branch-card tone-${tones[branch.track]} ${active?'active':''}`}>
    <button className="branch-select" aria-pressed={active} onClick={select}><div><Badge tone={tones[branch.track]}>{branch.probability}%</Badge><span className="code">+{branch.delay}{t('days')}</span></div><p>{branch.summary[lang]}</p><small>{t('actions')} · {branch.payoffs.length} {t('agents')}</small></button>
    <details><summary>{t('payoffs')} <ChevronDown size={13}/></summary><div className="payoff-list">{branch.payoffs.map(p=><div key={p.personaId}><span>{personas.find(persona=>persona.id===p.personaId)?.role[lang]}<small>{p.action?.[lang]}</small></span><b className={p.payoff<0?'negative':'positive'}>{p.payoff>0?'+':''}{p.payoff}</b></div>)}</div></details>
  </article>
}
