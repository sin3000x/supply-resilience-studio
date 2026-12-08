import { useState, type FormEvent } from 'react'
import { Activity, ArrowRight, AudioLines, CalendarDays, ChevronDown, CircleDot, Globe2, Hash, ListFilter, MapPin, Plus, Radio, Search, Settings2, ShieldAlert, Ship, SlidersHorizontal, Waves, Wind, ChartNoAxesCombined, X } from 'lucide-react'
import { anchors, avoidanceIds, channels, eventDay, events, getRouteOptions, regions, selectedImpacts, severity, signals, stampLabel, topLanes, uniqueLanes } from '../../data/demoScenario'
import { pair, translator } from '../../i18n'
import type { AppState, Channel, NewsSource, RiskEvent, SourceCategory, WatchlistKeyword } from '../../types'
import { Badge, Metric, Modal, Tabs, Toggle } from '../ui'
import { WorldMapCanvas, type MapMarker, type MapRoute } from '../WorldMapCanvas'

const categories: SourceCategory[] = ['world','regional','trade','shipping','official','weather','market']
const periods = [{id:'24h',days:1},{id:'3d',days:3},{id:'7d',days:8},{id:'all',days:Infinity}] as const
const defaultMapRoutes = topLanes.slice(0,5).flatMap(lane=>{
  const option = getRouteOptions(lane,[])[0]
  if(!option) return []
  return [{id:lane,points:option.anchors.filter(id=>anchors[id].kind!=='country').map(id=>[anchors[id].lon,anchors[id].lat] as [number,number])}]
})
const iconByChannel = {maritime:Waves,policy:ShieldAlert,weather:Wind,market:ChartNoAxesCombined}
const channelStyle = {maritime:'guarded',policy:'critical',weather:'high',market:'violet'}
const markerOffsets: [number,number][] = [[23,-14],[-14,20],[-11,-21],[30,17],[-15,2],[-19,-8]]
const markerNames = [pair('霍尔木兹','Hormuz'),pair('曼德海峡','Bab-el-Mandeb'),pair('中东空域','Middle East FIRs'),pair('杰贝阿里','Jebel Ali'),pair('红海','Red Sea'),pair('苏伊士','Suez')]
const extraMapHubs = [['city:CNSNZ','CNSNZ',[-3,-5]],['city:NLAMS','NLAMS',[2,-4]],['city:HKHKG','HKHKG',[11,10]]] as const

export function RiskIntelligenceView({state,toggleEvent,goNext,setSources,setWatchlist}:{
  state:AppState;toggleEvent:(id:string)=>void;goNext:()=>void;setSources:(sources:NewsSource[])=>void;setWatchlist:(watchlist:WatchlistKeyword[])=>void
}) {
  const {language, selectedEventIds, sources, watchlist}=state
  const t=translator(language)
  const [channel,setChannel]=useState<'all'|Channel>('all')
  const [tab,setTab]=useState<'events'|'signals'|'ranking'>('events')
  const [period,setPeriod]=useState<typeof periods[number]['id']>('7d')
  const [day,setDay]=useState(8)
  const [sourceOpen,setSourceOpen]=useState(false)
  const [sourceCategory,setSourceCategory]=useState<'all'|SourceCategory>('all')
  const [query,setQuery]=useState('')
  const [keywordInput,setKeywordInput]=useState('')
  const [showKeyword,setShowKeyword]=useState(false)
  const [activeKeyword,setActiveKeyword]=useState<string|null>(null)
  const [hovered,setHovered]=useState<string|null>(null)
  const [expanded,setExpanded]=useState<string[]>([])
  const start=day-periods.find(item=>item.id===period)!.days+1
  const keyword=watchlist.find(item=>item.id===activeKeyword&&item.enabled)
  const filtered=events.filter(event=>{
    const eventDate=eventDay(event.date)
    return eventDate<=day&&eventDate>=start&&(channel==='all'||event.channel===channel||channel==='maritime'&&event.channel==='policy')&&(!keyword||keyword.eventIds.includes(event.id))
  })
  const currentIds=filtered.map(event=>event.id)
  const enabledSources=new Set(sources.filter(source=>source.enabled).map(source=>source.name))
  const visibleSignals=signals.filter(signal=>currentIds.includes(signal.eventId)&&enabledSources.has(signal.source))
  const selectedVerified=uniqueLanes(selectedImpacts(selectedEventIds).filter(item=>item.verified))
  const activeLanes=new Set(uniqueLanes(selectedImpacts(selectedEventIds)))
  const focusedLanes=new Set(uniqueLanes(events.find(event=>event.id===hovered)?.lanes??[]))
  const routes:MapRoute[]=defaultMapRoutes.map(route=>({...route,kind:focusedLanes.has(route.id)?'focus':activeLanes.has(route.id)?'highlight':'context'}))
  const markers:MapMarker[] = [
    ...avoidanceIds.filter(id=>id!==avoidanceIds[3]).map(id=>({id,point:[anchors[id].lon,anchors[id].lat] as [number,number],label:anchors[id].name[language],kind:'choke' as const,tone:'high' as const})),
    ...extraMapHubs.map(([id,short,offset])=>({id,point:[anchors[id].lon,anchors[id].lat] as [number,number],label:anchors[id].name[language],kind:'hub' as const,short,tone:'guarded' as const,offset:[...offset] as [number,number]})),
    ...filtered.map((event):MapMarker=>{
      const index=events.indexOf(event)
      const selected=selectedEventIds.includes(event.id)
      return {id:event.id,point:event.coordinates,label:event.title[language],short:markerNames[index][language],offset:markerOffsets[index],kind:'risk' as const,tone:severity(event.score),selected,content:<>
        <div className="chip-row"><Badge tone={severity(event.score)}>{event.score} · {t(severity(event.score))}</Badge><Badge>{t(event.channel)}</Badge></div>
        <p>{event.summary[language]}</p><div className="map-popup-meta">{event.evidence[0].source} · {uniqueLanes(event.lanes).length} {t('laneImpact')}</div>
        <button className="button" onClick={()=>toggleEvent(event.id)}>{t(selected?'deselect':'select')}</button>
      </>}
    }),
  ]
  const toggleExpanded=(id:string)=>setExpanded(list=>list.includes(id)?list.filter(item=>item!==id):[...list,id])
  const addKeyword=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    const value=keywordInput.trim()
    if(!value) return
    const match=watchlist.find(item=>Object.values(item.label).some(label=>label.toLowerCase()===value.toLowerCase()))
    if(match){setActiveKeyword(match.id);if(!match.enabled)setWatchlist(watchlist.map(item=>item.id===match.id?{...item,enabled:true}:item))}
    else{
      const eventIds=events.filter(item=>[...Object.values(item.title),...Object.values(item.summary),...item.evidence.map(e=>e.headline)].some(text=>text.toLowerCase().includes(value.toLowerCase()))).map(item=>item.id)
      const id=crypto.randomUUID()
      setWatchlist([...watchlist,{id,label:pair(value,value),enabled:true,count:eventIds.length,eventIds}])
      setActiveKeyword(id)
    }
    setKeywordInput('');setShowKeyword(false)
  }
  const addSource=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    const data=new FormData(event.currentTarget)
    const name=String(data.get('name')).trim()
    const url=String(data.get('url')).trim()
    if(!name||!/^https?:\/\//i.test(url)||sources.some(source=>source.name.toLowerCase()===name.toLowerCase())) return
    setSources([...sources,{name,url,category:data.get('category') as SourceCategory,enabled:true}])
    setSourceCategory('all')
    event.currentTarget.reset()
  }
  return <div className="stage-view stage-one">
    <div className="page-heading">
      <div><div className="eyebrow"><span className="live-dot"/>{t('live')}<span className="eyebrow-separator"/>X-SIGNAL</div><h1>{t('scenario')}</h1><p>{t('scenarioDescription')}</p></div>
      <div className="date-pill"><CalendarDays size={15}/><span>2026.12.01 — 12.08</span><small>UTC</small></div>
    </div>
    <div className="stage-one-layout">
      <aside className="risk-sidebar surface">
        <section className="side-section"><h2><AudioLines size={15}/>{t('channels')}</h2>
          {([{id:'all',label:'allSignals',Icon:ListFilter},{id:'maritime',label:'geopolitics',Icon:Ship},{id:'weather',label:'weather',Icon:Wind},{id:'market',label:'market',Icon:ChartNoAxesCombined}] as const).map(({id,label,Icon})=><button key={id} onClick={()=>setChannel(id)} aria-pressed={channel===id} className={`channel-button ${channel===id?'active':''}`}><Icon size={15}/><span>{t(label)}</span><span className="channel-count tnum">{events.filter(e=>id==='all'||e.channel===id||id==='maritime'&&e.channel==='policy').length}</span></button>)}
        </section>
        <section className="side-section watchlist"><h2><Hash size={15}/>{t('watchlist')}<button className="icon-button mini" title={t('addKeyword')} aria-label={t('addKeyword')} onClick={()=>setShowKeyword(!showKeyword)}><Plus size={15}/></button></h2>
          <label className="search-field"><Search size={14}/><input placeholder={t('searchKeywords')} value={query} onChange={event=>setQuery(event.target.value)}/></label>
          {showKeyword&&<form className="keyword-form" onSubmit={addKeyword}><input autoFocus value={keywordInput} placeholder={t('addKeyword')} onChange={event=>setKeywordInput(event.target.value)} required/><button className="icon-button" aria-label={t('add')}><Plus size={15}/></button></form>}
          <ul>{watchlist.filter(item=>Object.values(item.label).some(label=>label.toLowerCase().includes(query.toLowerCase()))).map(item=><li key={item.id} className={`${activeKeyword===item.id?'active':''} ${item.enabled?'':'disabled'}`}>
            <button className="watch-filter" onClick={()=>setActiveKeyword(activeKeyword===item.id?null:item.id)} disabled={!item.enabled} aria-pressed={activeKeyword===item.id}><Hash size={12}/><span>{item.label[language]}</span><small className="tnum" title={item.anchor?t('laneImpact'):t('riskSignals')}>{item.count}</small></button>
            <Toggle label={item.label[language]} checked={item.enabled} onChange={()=>{setWatchlist(watchlist.map(entry=>entry.id===item.id?{...entry,enabled:!entry.enabled}:entry));if(activeKeyword===item.id)setActiveKeyword(null)}}/>
            <button className="icon-button mini remove-keyword" aria-label={`${t('remove')} ${item.label[language]}`} onClick={()=>{setWatchlist(watchlist.filter(entry=>entry.id!==item.id));if(activeKeyword===item.id)setActiveKeyword(null)}}><X size={12}/></button>
          </li>)}</ul>
        </section>
        <section className="side-section side-sources"><button className="button source-button" onClick={()=>setSourceOpen(true)}><Settings2 size={15}/>{t('sources')}<span className="tnum">{enabledSources.size}</span></button></section>
      </aside>
      <div className="risk-main">
        <div className="overview-metrics">
          <Metric label={t('riskSignals')} value={String(events.length).padStart(2,'0')} icon={<Activity size={18}/>} tone="critical"/>
          <Metric label={t('verifiedLanes')} value={selectedVerified.length} icon={<Globe2 size={18}/>} tone="guarded"/>
          <Metric label={t('sourceCoverage')} value={String(enabledSources.size).padStart(2,'0')} icon={<Radio size={18}/>} tone="good"/>
        </div>
        <section className="surface map-card">
          <div className="section-head"><div className="section-title"><span className="section-icon"><Globe2 size={17}/></span><div><h2>{t('situationMap')}</h2><small>{t('mapRegion')}</small></div></div>
            <Tabs className="compact" value={period} onChange={setPeriod} items={periods.map(item=>({id:item.id,label:item.id==='all'?t('all'):item.id}))}/>
          </div>
          <WorldMapCanvas language={language} routes={routes} markers={markers} height={350} onHover={setHovered}>
            <div className="map-legend"><span><i className="legend-dot critical"/>{t('critical')}</span><span><i className="legend-dot high"/>{t('high')}</span><span><i className="legend-diamond"/>{t('chokepoint')}</span><span><i className="legend-line"/>{t('corridorLine')}</span></div>
          </WorldMapCanvas>
          <div className="timeline"><div className="timeline-label"><CalendarDays size={14}/><span>{t('timeline')}</span><strong className="tnum">12 / {String(day).padStart(2,'0')}</strong></div>
            <div className="timeline-control"><input type="range" min={1} max={8} value={day} aria-label={t('timeline')} onChange={event=>setDay(Number(event.target.value))}/><div className="timeline-dates">{Array.from({length:8},(_,index)=><button key={index} onClick={()=>setDay(index+1)} className={day===index+1?'active':''} aria-pressed={day===index+1}>12/{String(index+1).padStart(2,'0')}</button>)}</div></div>
          </div>
        </section>
        <section className="event-section" id="scenario-events">
          <div className="event-tabs"><Tabs value={tab} onChange={setTab} items={[{id:'events',label:<><ListFilter size={15}/>{t('eventTab')} <span>{filtered.length}</span></>},{id:'signals',label:<><Radio size={15}/>{t('signalTab')}</>},{id:'ranking',label:<><ChartNoAxesCombined size={15}/>{t('ranking')}</>}]}/><span className="model-note"><CircleDot size={12}/> {t('estimated')}</span></div>
          {tab==='events'&&(filtered.length?<div className="event-grid">{filtered.map(event=><EventCard key={event.id} event={event} language={language} checked={selectedEventIds.includes(event.id)} toggle={()=>toggleEvent(event.id)} expanded={expanded.includes(event.id)} expand={()=>toggleExpanded(event.id)} onHover={setHovered}/>)}</div>:<div className="surface empty">{t('noEvents')}</div>)}
          {tab==='signals'&&<div className="signal-grid">{channels.map(id=>{const Icon=iconByChannel[id];const items=visibleSignals.filter(signal=>signal.channel===id);return <article key={id} className="surface signal-column"><h3><Icon size={16}/>{t(id)} <Badge>{items.length}</Badge></h3>{items.length?items.map(signal=><div key={signal.headline} className="signal-item"><small>{signal.source} · {stampLabel(signal.date)}</small><p>{signal.headline}</p><button className="text-button" onClick={()=>{setExpanded([signal.eventId]);setTab('events')}}>{signal.eventId} <ArrowRight size={12}/></button></div>):<p className="muted">{t('noSignals')}</p>}</article>})}</div>}
          {tab==='ranking'&&<div className="surface rankings">{regions.map(region=>({region,related:region.eventIds.map(index=>events[index-1]).filter(event=>currentIds.includes(event.id))})).sort((a,b)=>Math.max(0,...b.related.map(event=>event.score))-Math.max(0,...a.related.map(event=>event.score))).map(({region,related},index)=>{const score=Math.max(0,...related.map(event=>event.score));return <div key={region.name.en} className="ranking-row"><span className="tnum">{String(index+1).padStart(2,'0')}</span><b>{region.name[language]}</b><div className="meter"><span className={`tone-${severity(score)}`} style={{width:score+'%'}}/></div><strong className="tnum">{score||'–'}</strong><small>{uniqueLanes(related.flatMap(event=>event.lanes)).length} {t('laneImpact')}</small></div>})}</div>}
        </section>
      </div>
    </div>
    <footer className="selection-dock surface"><div className="selection-label"><span className="section-icon"><SlidersHorizontal size={16}/></span><div><strong>{selectedEventIds.length} {t('eventsSelected')}</strong><small>{selectedVerified.length} {t('verifiedLanes')}</small></div></div><div className="chip-row selection-chips">{selectedEventIds.map(id=><button key={id} className="chip code" onClick={()=>toggleEvent(id)} aria-label={`${t('remove')} ${id}`}>{id}<X size={12}/></button>)}</div><button className="button primary" onClick={goNext} disabled={!selectedEventIds.length}>{t('enterSimulation')} <span className="cta-extra">· MiroFish</span><ArrowRight size={16}/></button></footer>
    {sourceOpen&&<Modal title={t('sources')} close={()=>setSourceOpen(false)} t={t}>
      <p className="muted">{t('sourcesHelp')}</p><Tabs className="wrap-tabs" value={sourceCategory} onChange={setSourceCategory} items={(['all',...categories] as const).map(id=>({id,label:t(id)}))}/>
      <div className="source-list">{sources.filter(source=>sourceCategory==='all'||source.category===sourceCategory).map(source=><div key={source.name} className="source-row"><div><strong>{source.name}</strong><small>{source.url}</small></div><Badge>{t(source.category)}</Badge><Toggle label={source.name} checked={source.enabled} onChange={()=>setSources(sources.map(item=>item.name===source.name?{...item,enabled:!item.enabled}:item))}/></div>)}</div>
      <form className="source-form" onSubmit={addSource}><input required name="name" placeholder={t('sourceName')} aria-label={t('sourceName')}/><input required name="url" type="url" pattern="https?://.+" placeholder={t('sourceUrl')} aria-label={t('sourceUrl')}/><select name="category" aria-label={t('channels')}>{categories.map(id=><option key={id} value={id}>{t(id)}</option>)}</select><button className="button primary"><Plus size={14}/>{t('add')}</button></form>
    </Modal>}
  </div>
}

function EventCard({event,language,checked,toggle,expanded,expand,onHover}:{
  event:RiskEvent;language:AppState['language'];checked:boolean;toggle:()=>void;expanded:boolean;expand:()=>void;onHover:(id:string|null)=>void
}) {
  const t=translator(language)
  const Icon=iconByChannel[event.channel]
  const laneCount=uniqueLanes(event.lanes).length
  const distinct=event.lanes.filter((item,index,list)=>list.findIndex(entry=>entry.id===item.id)===index)
  return <article className={`surface event-card ${checked?'selected':''}`} onMouseEnter={()=>onHover(event.id)} onMouseLeave={()=>onHover(null)}>
    <div className="event-meta"><label><input type="checkbox" checked={checked} onChange={toggle} aria-label={event.title[language]}/><span className="code">{event.id}</span></label><span className={`event-score tone-${severity(event.score)}`}><i/>{t(severity(event.score))}<b className="tnum">{event.score}</b></span></div>
    <h3>{event.title[language]}</h3><p>{event.summary[language]}</p>
    <div className="event-details"><Badge tone={channelStyle[event.channel]}><Icon size={12}/>{t(event.channel)}</Badge><time className="code">{stampLabel(event.date)}</time></div>
    <div className="lane-strip"><div><MapPin size={13}/><strong>{t('laneImpact')}</strong><span className="tnum">{laneCount}</span></div><div className="chip-row">{distinct.slice(0,2).map(item=><Badge key={item.id}><span className="code">{item.id}</span><span>{t(item.mode)} · {t(item.exposure)}</span></Badge>)}{laneCount>2&&<Badge>+{laneCount-2}</Badge>}</div></div>
    <button className="text-button evidence-button" onClick={expand} aria-expanded={expanded}>{t('evidence')} <span className="tnum">{event.evidence.length}</span><ChevronDown size={14} className={expanded?'rotate':''}/></button>
    {expanded&&<div className="evidence-list">{event.evidence.map(evidence=><div key={evidence.headline}><small>{evidence.source} · {stampLabel(evidence.date)}</small><p>{evidence.headline}</p></div>)}<details><summary>{t('laneImpact')} ({laneCount})</summary><div className="chip-row">{distinct.map(item=><Badge key={item.id}><span className="code">{item.id}</span>{t(item.mode)} · {t(item.exposure)}</Badge>)}</div></details></div>}
  </article>
}
