import { useEffect, useRef, useState } from 'react'
import { TopBar } from './components/TopBar'
import { RiskIntelligenceView } from './components/stage1/RiskIntelligenceView'
import { NetworkImpactView } from './components/stage2/NetworkImpactView'
import { DecisionLabView } from './components/stage3/DecisionLabView'
import { buildCopilotReply, CopilotPanel } from './components/CopilotPanel'
import { computeSimulation, events, getRouteOptions, initialPersonas, initialWatchlist, newsSources, selectedImpacts, topLanes, uniqueLanes } from './data/demoScenario'
import { translator } from './i18n'
import type { AgentPersona, AppState, CopilotAction, Stage, Theme } from './types'

const initialEvents=events.slice(0,2).map(event=>event.id)
const inferredAvoid=(ids:string[])=>[...new Set(events.filter(event=>ids.includes(event.id)).flatMap(event=>event.avoidance))]
const readPreference=(key:string)=>localStorage.getItem('resilflow:'+key)
function initialState():AppState{
  const savedTheme=readPreference('theme')
  return {stage:1,language:readPreference('language')==='en'?'en':'zh',theme:savedTheme==='light'||savedTheme==='system'?savedTheme:'dark',
    copilotOpen:false,selectedEventIds:initialEvents,personas:initialPersonas,sources:newsSources,watchlist:initialWatchlist,
    simulation:computeSimulation(initialEvents,initialPersonas),branchId:'r3-b0',runProgress:null,personasDirty:false,
    decisionView:'routes',laneId:topLanes[0],avoidedAnchors:inferredAvoid(initialEvents),adoptedRoutes:{},strategies:[],messages:[]}
}
export default function App() {
  const [state,setState]=useState(initialState)
  const appliedPersonas=useRef(initialPersonas)
  const main=useRef<HTMLElement>(null)
  const t=translator(state.language)
  const [visited,setVisited]=useState<Stage[]>([1])
  const patch=(values:Partial<AppState>)=>setState(current=>({...current,...values}))
  useEffect(()=>{
    const preference=window.matchMedia('(prefers-color-scheme: dark)')
    const apply=()=>{
      const actual=state.theme==='system'?(preference.matches?'dark':'light'):state.theme
      document.documentElement.dataset.theme=actual
      document.documentElement.classList.toggle('dark',actual==='dark')
    }
    apply()
    preference.addEventListener('change',apply)
    localStorage.setItem('resilflow:theme',state.theme)
    return ()=>preference.removeEventListener('change',apply)
  },[state.theme])
  useEffect(()=>{
    document.documentElement.lang=state.language==='zh'?'zh-CN':'en'
    document.title=`ResilFlow · ${translator(state.language)('studio')}`
    localStorage.setItem('resilflow:language',state.language)
  },[state.language])
  useEffect(()=>{main.current?.scrollTo({top:0});window.scrollTo(0,0)},[state.stage])
  useEffect(()=>{
    if(state.runProgress===null) return
    const timer=window.setTimeout(()=>{
      if(state.runProgress!==null&&state.runProgress<3){
        patch({runProgress:state.runProgress+1})
        return
      }
      appliedPersonas.current=state.personas
      patch({simulation:computeSimulation(state.selectedEventIds,state.personas),personasDirty:false,runProgress:null})
    },state.runProgress===3?240:410)
    return ()=>window.clearTimeout(timer)
  },[state.runProgress,state.personas,state.selectedEventIds])
  const setEventIds=(ids:string[])=>{
    const before=inferredAvoid(state.selectedEventIds)
    const after=inferredAvoid(ids)
    const avoidedAnchors=[...new Set([...state.avoidedAnchors.filter(id=>!before.includes(id)||after.includes(id)),...after.filter(id=>!before.includes(id))])]
    const affected=uniqueLanes(selectedImpacts(ids))
    const laneId=affected.length&&!affected.includes(state.laneId)?topLanes.find(id=>affected.includes(id))??affected[0]:state.laneId
    patch({selectedEventIds:ids,avoidedAnchors,laneId,simulation:computeSimulation(ids,appliedPersonas.current)})
  }
  const toggleEvent=(id:string)=>setEventIds(state.selectedEventIds.includes(id)?state.selectedEventIds.filter(item=>item!==id):[...state.selectedEventIds,id])
  const go=(stage:Stage)=>{setVisited(current=>current.includes(stage)?current:[...current,stage]);patch({stage})}
  const setTheme=(theme:Theme)=>patch({theme})
  const run=()=>{if(state.selectedEventIds.length&&state.runProgress===null)patch({runProgress:0})}
  const updatePersona=(id:string,changes:Partial<AgentPersona>)=>patch({personas:state.personas.map(persona=>persona.id===id?{...persona,...changes}:persona),personasDirty:true})
  const adopt=(lane:string,option:string,force=false)=>{
    const chosen=getRouteOptions(lane,state.avoidedAnchors).find(item=>item.id===option&&!item.baseline)
    if(!chosen) return false
    const adoptedRoutes={...state.adoptedRoutes}
    if(adoptedRoutes[lane]===option&&!force) delete adoptedRoutes[lane]
    else {
      if(chosen.blocked.length) return false
      adoptedRoutes[lane]=option
    }
    patch({adoptedRoutes,laneId:lane})
    return true
  }
  const toggleStrategy=(id:string)=>patch({strategies:state.strategies.includes(id)?state.strategies.filter(item=>item!==id):[...state.strategies,id]})
  const send=(question:string,intent?:string)=>setState(current=>({...current,messages:[...current.messages,{id:crypto.randomUUID(),role:'user',text:question},buildCopilotReply(current,question,intent)]}))
  const execute=(action:CopilotAction):boolean=>{
    switch(action.type){
      case 'events':setEventIds([...new Set([...state.selectedEventIds,...action.ids])]);return true
      case 'stage':go(action.stage);return true
      case 'run':if(!state.selectedEventIds.length||state.runProgress!==null)return false;run();return true
      case 'route':if(!adopt(action.lane,action.option,true))return false;go(3);patch({decisionView:'routes'});return true
      case 'node':if(!state.strategies.includes(action.id))toggleStrategy(action.id);go(3);patch({decisionView:'nodes'});return true
    }
  }
  return <div className={`app ${state.copilotOpen?'copilot-open':''}`}>
    <TopBar state={state} go={go} setTheme={setTheme} toggleLanguage={()=>patch({language:state.language==='zh'?'en':'zh'})} toggleCopilot={()=>patch({copilotOpen:!state.copilotOpen})}/>
    <main ref={main} className="workspace" aria-label={t('studio')}>
      <div hidden={state.stage!==1}><RiskIntelligenceView state={state} toggleEvent={toggleEvent} goNext={()=>go(2)} setSources={sources=>patch({sources})} setWatchlist={watchlist=>patch({watchlist})}/></div>
      {visited.includes(2)&&<div hidden={state.stage!==2}><NetworkImpactView state={state} go={go} toggleEvent={toggleEvent} run={run} setBranch={branchId=>patch({branchId})} updatePersona={updatePersona}/></div>}
      {visited.includes(3)&&<div hidden={state.stage!==3}><DecisionLabView state={state} setView={decisionView=>patch({decisionView})} setLane={laneId=>patch({laneId})} toggleAvoid={id=>patch({avoidedAnchors:state.avoidedAnchors.includes(id)?state.avoidedAnchors.filter(item=>item!==id):[...state.avoidedAnchors,id]})} adopt={adopt} toggleStrategy={toggleStrategy}/></div>}
    </main>
    <CopilotPanel state={state} close={()=>patch({copilotOpen:false})} send={send} execute={execute}/>
  </div>
}
