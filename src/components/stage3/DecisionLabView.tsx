import { useState } from 'react'
import { ArrowDownToLine, ArrowRight, Box, Check, ChevronRight, CircleDollarSign, Clock, FileText, GitCompareArrows, Globe2, MapPin, Network, Route, Shield, Truck } from 'lucide-react'
import { anchors, avoidanceIds, computeResilience, getRouteOptions, laneById, laneLabel, lanes, selectedImpacts, strategies, topLanes, uniqueLanes, warehouses } from '../../data/demoScenario'
import { pair, translator } from '../../i18n'
import type { AppState, Coordinates, RouteOption } from '../../types'
import { Badge, Metric, Modal, Tabs, Toggle } from '../ui'
import { WorldMapCanvas, type MapMarker } from '../WorldMapCanvas'

const point = (id:string):Coordinates => [anchors[id].lon, anchors[id].lat]
const showAnchor = (id:string) => anchors[id].kind!=='country' && anchors[id].kind!=='sea'
const getPoints = (route:RouteOption) => route.anchors.filter(showAnchor).map(point)
const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0})
const compactMoney = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:1})
const sorters = {
  balanced:(a:RouteOption,b:RouteOption)=>b.resilience-a.resilience,
  fastest:(a:RouteOption,b:RouteOption)=>a.deltaDays-b.deltaDays,
  cheapest:(a:RouteOption,b:RouteOption)=>a.costMultiplier-b.costMultiplier,
}

export function DecisionLabView({state,setView,setLane,toggleAvoid,adopt,toggleStrategy}:{
  state:AppState;setView:(view:AppState['decisionView'])=>void;setLane:(id:string)=>void;toggleAvoid:(id:string)=>void;adopt:(lane:string,option:string)=>void;toggleStrategy:(id:string)=>void
}) {
  const lang=state.language
  const t=translator(lang)
  const view=state.decisionView
  const [objective,setObjective]=useState<keyof typeof sorters>('balanced')
  const [activeByLane,setActiveByLane]=useState<Record<string,string>>({})
  const [briefOpen,setBriefOpen]=useState(false)
  const [baseline,...options]=getRouteOptions(state.laneId,state.avoidedAnchors)
  const ranked=[...options].sort((a,b)=>a.blocked.length-b.blocked.length||sorters[objective](a,b))
  const active=ranked.find(option=>option.id===activeByLane[state.laneId])??ranked.find(option=>option.id===state.adoptedRoutes[state.laneId])??ranked[0]
  const impacted=uniqueLanes(selectedImpacts(state.selectedEventIds))
  const priority=[...new Set([...topLanes,...impacted])]
  const branch=state.simulation.flatMap(round=>round.branches).find(item=>item.id===state.branchId)??state.simulation[2].branches[0]
  const result=computeResilience(state.strategies,branch.dos,branch.delay)
  const currentLane=laneById[state.laneId]
  const allAdopted=Object.entries(state.adoptedRoutes).map(([lane, id])=>({lane,option:getRouteOptions(lane,state.avoidedAnchors).find(item=>item.id===id)}))
  const counts=allAdopted.length+state.strategies.length
  const exportPackage=()=>{
    const payload={scenario:'Middle East & Red Sea Crisis',asOf:'2026-12-08',units:{currency:'USD'},selectedEvents:state.selectedEventIds,branch,avoidedAnchors:state.avoidedAnchors,routes:allAdopted,strategies:strategies.filter(strategy=>state.strategies.includes(strategy.id)),resilience:result}
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}))
    const link=document.createElement('a')
    link.href=url;link.download='resilflow-decision-package.json';link.click()
    window.setTimeout(()=>URL.revokeObjectURL(url),1000)
    setBriefOpen(true)
  }
  const labelOffsets:Record<string,[number,number]> = {
    'city:AEDXB':[-18,-10],
    'port:AEFJR':[16,12],
    'port:AEKLF':[16,-10],
    'airport:DXB':[-16,12],
    'port:OMSLL':[14,10],
  }
  const routeMarkers:MapMarker[] = [
    ...[...new Set(active?.anchors.filter(showAnchor)??[])].map(id=>({id,point:point(id),offset:labelOffsets[id],label:anchors[id].name[lang],short:['city','port','airport','rail-terminal'].includes(anchors[id].kind)?(id.split(':')[1]):undefined,kind:'hub' as const,tone:'good' as const,content:<Badge><span className="code">{id}</span></Badge>})),
    ...[...new Set([...(baseline?.blocked??[]),...(active?.blocked??[])])].map(id=>({id:`blocked:${id}`,point:point(id),label:anchors[id].name[lang],kind:'blocked' as const,tone:'critical' as const,content:<Badge tone="critical">{t('blocked')}</Badge>})),
  ]
  const nodeMarkers:MapMarker[]=[
    ...warehouses.map(w=>({id:w.id,point:point(w.anchor),offset:w.anchor==='city:AEDXB'?[-16,-12] as [number,number]:undefined,label:anchors[w.anchor].name[lang],short:w.id.split(':')[1],kind:'warehouse' as const,tone:(result.after[w.id]<w.safetyStock!?'critical':result.after[w.id]<w.safetyStock!+4?'high':'good') as MapMarker['tone'],content:<><p>{t('inventory')} <strong className="code">{result.before[w.id]} → {result.after[w.id]} DOS</strong></p><p>{t('safety')} {w.safetyStock} DOS · {t('exposure')} {w.exposure}%</p></>})),
    ...strategies.map(strategy=>({id:strategy.id,point:point(strategy.anchor),label:strategy.title[lang],kind:'candidate' as const,tone:'good' as const,selected:state.strategies.includes(strategy.id),content:<><p>{strategy.description[lang]}</p><button className="button" onClick={()=>toggleStrategy(strategy.id)}>{t(state.strategies.includes(strategy.id)?'deselect':'select')}</button></>})),
  ]
  const resilienceMetrics=<div className="resilience-metrics">
    <Metric label={t('resilience')} value={`${result.score} → ${result.afterScore}`} tone="good" icon={<Shield size={16}/>}/>
    <Metric label={t('delayReduction')} value={`${result.delay}${t('days')}`} tone="guarded" icon={<Clock size={16}/>}/>
    <Metric label={t('stockout')} value={`${result.stockout}%`} tone="high" icon={<Box size={16}/>}/>
    <Metric label={t('sla')} value={`${result.sla}% → ${result.afterSla}%`} tone="good"/>
    <Metric label={t('roi')} value={`${result.roi}%`} tone={result.roi<0?'critical':'good'} icon={<CircleDollarSign size={16}/>}/>
    <Metric label={t('payback')} value={result.payback===null?'–':`${result.payback}${t('months')}`}/>
  </div>
  return <div className="stage-view">
    <div className="page-heading"><div><div className="eyebrow"><span className="live-dot"/>DECISION LAB</div><h1>{t('stage3')}</h1><p>{pair('比较多式联运替代路径，评估库存和仓网调整带来的韧性收益。','Compare multimodal routes and evaluate resilience gains from warehouse and inventory changes.')[lang]}</p></div><Badge tone="good"><Check size={14}/>{counts} {t('adopted')}</Badge></div>
    <Tabs className="decision-tabs" value={view} onChange={setView} items={[{id:'routes',label:<><Route size={15}/>{t('routeLab')}</>},{id:'nodes',label:<><Network size={15}/>{t('nodeLab')}</>}]}/>
    {view==='routes'&&<div className="decision-layout">
      <aside className="surface decision-filters">
        <section className="side-section"><h2><Route size={15}/>{t('odLane')}</h2><label className="field-label"><select value={state.laneId} aria-label={t('odLane')} onChange={event=>setLane(event.target.value)}>
          <optgroup label={t('laneImpact')}>{priority.map(id=><option value={id} key={id}>{id} · {laneLabel(id,lang)}</option>)}</optgroup>
          <optgroup label={t('all')}>{lanes.filter(lane=>!priority.includes(lane.id)).map(lane=><option value={lane.id} key={lane.id}>{lane.id} · {laneLabel(lane.id,lang)}</option>)}</optgroup>
        </select></label><div className="od-caption"><strong>{laneLabel(state.laneId,lang)}</strong><Badge tone={currentLane?.basis==='verified'?'good':'plain'}>{t(currentLane?.basis==='verified'?'verified':'reference')}</Badge></div></section>
        <section className="side-section"><h2><Shield size={15}/>{t('avoid')}</h2>{avoidanceIds.map(id=><div className="avoid-row" key={id}><span>{anchors[id].name[lang]}</span><Toggle label={anchors[id].name[lang]} checked={state.avoidedAnchors.includes(id)} onChange={()=>toggleAvoid(id)}/></div>)}</section>
        <section className="side-section"><h2><GitCompareArrows size={15}/>{t('objective')}</h2><select value={objective} aria-label={t('objective')} onChange={event=>{setObjective(event.target.value as typeof objective);setActiveByLane({})}}>{(['balanced','fastest','cheapest'] as const).map(value=><option key={value} value={value}>{t(value)}</option>)}</select></section>
      </aside>
      <div className="decision-main">
        <div className="surface map-card"><div className="section-head"><div className="section-title"><span className="section-icon"><Globe2 size={17}/></span><div><h2>{t('routeMap')}</h2><small className="code">{state.laneId}</small></div></div><Badge>{t('estimated')}</Badge></div>
          <WorldMapCanvas language={lang} routes={[...(baseline?[{id:'base',points:getPoints(baseline),kind:'baseline' as const}]:[]),...(active?[{id:active.id,points:getPoints(active),kind:'active' as const}]:[])]} markers={routeMarkers} height={350}><div className="map-legend"><span><i className="legend-line baseline"/>{t('baseline')}</span><span><i className="legend-line alt"/>{t('alternative')}</span><span><i className="legend-x">×</i>{t('blocked')}</span></div></WorldMapCanvas>
        </div>
        <div className="section-head plain-head"><h2>{t('alternatives')} <Badge>{ranked.length}</Badge></h2><button className="text-button" onClick={()=>setBriefOpen(true)}><FileText size={15}/>{t('brief')} <ChevronRight size={14}/></button></div>
        <div className="route-grid">{ranked.map(option=><article key={option.id} className={`surface route-card ${option.id===active?.id?'selected':''}`}>
          <button className="route-select" onClick={()=>setActiveByLane({...activeByLane,[state.laneId]:option.id})} aria-pressed={option.id===active?.id}><div className="route-title"><span className="section-icon"><Truck size={16}/></span><h3>{option.title[lang]}</h3></div><div className="chip-row"><Badge tone="guarded">{t(option.mode)}</Badge>{option.blocked.length>0&&<Badge tone="critical">{t('blocked')} · {option.blocked.length}</Badge>}{option.modeled&&<Badge>{t('estimated')}</Badge>}</div></button>
          <div className="anchor-chain">{option.anchors.map((id,index)=><span key={id+index}><span className="code">{id}</span>{index<option.anchors.length-1&&<ChevronRight size={11}/>}</span>)}</div>
          <div className="route-metrics"><div><small>{t('leadTime')}</small><b className="tnum">{option.deltaDays>0?'+':''}{option.deltaDays}{t('days')}</b></div><div><small>{t('cost')}</small><b className="tnum">{option.costMultiplier.toFixed(2)}×</b></div><div><small>{t('resilience')}</small><b className="tnum">{option.resilience}<small>/100</small></b></div></div>
          <button className={`button ${state.adoptedRoutes[state.laneId]===option.id?'adopted':option.id===active?.id?'primary':''}`} disabled={option.blocked.length>0&&state.adoptedRoutes[state.laneId]!==option.id} onClick={()=>adopt(state.laneId,option.id)} title={state.adoptedRoutes[state.laneId]===option.id?t('undoAdopt'):undefined}>{state.adoptedRoutes[state.laneId]===option.id?<Check size={15}/>:<ArrowRight size={15}/>} {t(state.adoptedRoutes[state.laneId]===option.id?'routeAdopted':'adopt')}</button>
        </article>)}</div>
      </div>
    </div>}
    {view==='nodes'&&<div className="node-lab-layout">
      <div className="decision-main">
        <div className="surface map-card"><div className="section-head"><div className="section-title"><span className="section-icon"><MapPin size={17}/></span><div><h2>{t('resilienceMap')}</h2><small>{t('currentWarehouses')} · {t('candidate')}</small></div></div><Badge tone="good">{state.strategies.length} / {strategies.length}</Badge></div>
          <WorldMapCanvas language={lang} markers={nodeMarkers} height={343}><div className="map-legend"><span><i className="legend-dot good"/>{t('currentWarehouses')}</span><span><i className="legend-diamond"/>{t('candidate')}</span></div></WorldMapCanvas></div>
        <section className="surface dos-card"><div className="section-head"><h2>{t('warehouseWater')}</h2><div className="chip-row"><Badge>{t('baseline')}</Badge><Badge tone="good">{t('whatIf')}</Badge></div></div>
          <div className="dos-chart">{warehouses.map(w=><div className="dos-row" key={w.id}><strong>{anchors[w.anchor].name[lang]}</strong><div className="dos-bars"><i style={{width:`${result.before[w.id]/36*100}%`}}/><i style={{width:`${Math.min(100,result.after[w.id]/36*100)}%`}}/></div><span className="code">{result.before[w.id]} → {result.after[w.id]} <small>DOS</small></span></div>)}</div></section>
      </div>
      <aside className="node-work">
        <section className="surface"><div className="section-head"><h2>{t('whatIf')}</h2><Badge tone="good">{state.strategies.length} {t('active')}</Badge></div><div className="strategy-list">{strategies.map(strategy=><article key={strategy.id} className={state.strategies.includes(strategy.id)?'selected':''}><div><strong>{strategy.title[lang]}</strong><Toggle label={strategy.title[lang]} checked={state.strategies.includes(strategy.id)} onChange={()=>toggleStrategy(strategy.id)}/></div><small className="code">{strategy.anchor} · {compactMoney.format(strategy.quarterlyCost)} / Q</small><p>{strategy.description[lang]}</p></article>)}</div></section>
        <section className="surface resilience-card"><div className="section-head"><h2>{t('beforeAfter')}</h2></div>{resilienceMetrics}<button className="button primary" onClick={exportPackage}><ArrowDownToLine size={16}/>{t('export')}</button></section>
      </aside>
    </div>}
    {briefOpen&&<Modal title={t('brief')} t={t} close={()=>setBriefOpen(false)}><div className="printable"><p className="muted">{t('scenario')} · 2026.12.01 — 12.08</p>{resilienceMetrics}{counts===0&&<p>{t('noDecisions')}</p>}<h3>{t('routes')}</h3><div className="report-list">{allAdopted.map(({lane,option})=><div key={lane}><div><strong className="code">{lane}</strong><small>{option?.title[lang]??'–'}</small></div>{option?.blocked.length?<Badge tone="critical">{t('blocked')}</Badge>:<Badge tone="good">{option?.resilience??'–'} / 100</Badge>}</div>)}</div><h3>{t('whatIf')}</h3><div className="report-list">{strategies.filter(strategy=>state.strategies.includes(strategy.id)).map(strategy=><div key={strategy.id}><div><strong>{strategy.title[lang]}</strong><small>{strategy.description[lang]}</small></div><Badge tone="good">+{strategy.resilience}</Badge></div>)}</div><p>{t('roi')} · <strong className="code">{money.format(result.quarterlyNet)} / Q</strong></p></div>{view==='routes'&&<button className="button primary" onClick={exportPackage}><ArrowDownToLine size={16}/>{t('export')}</button>}</Modal>}
  </div>
}
