import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowDownRight, ArrowRight, AtSign, BrainCircuit, ChevronDown, Send, Sparkles, X } from 'lucide-react'
import { anchors, computeResilience, laneById, strategies, uniqueLanes, warehouses } from '../data/demoScenario'
import { multimodalDataService } from '../services/multimodalDataService'
import { currentRouteQuery, decisionSignature, planLabel, routeTitle } from '../services/routeDecisions'
import { buildCompareModel, formatCostMultiplier, formatDeltaDays } from '../map/compare-model'
import { deriveSelectedImpacts } from '../services/riskIntelligenceService'
import { pair, translator } from '../i18n'
import type { AppState, CopilotAction, CopilotMessage, Localized, Stage } from '../types'
import { Badge } from './ui'

const prompts: Record<Stage,{intent:string;label:Localized}[]> = {
  1:[{intent:'risks',label:pair('总结核心风险','Summarize critical risks')},{intent:'lanes',label:pair('哪些线路受影响？','Which lanes are exposed?')},{intent:'select',label:pair('勾选三项核心事件','Select three key events')}],
  2:[{intent:'branch',label:pair('解释当前分支','Explain the selected branch')},{intent:'inventory',label:pair('哪些仓库存告急？','Which warehouses are at risk?')},{intent:'run',label:pair('重新运行推演','Re-run the simulation')}],
  3:[{intent:'routes',label:pair('对比当前线路方案','Compare routes for this lane')},{intent:'nodes',label:pair('试算塞拉莱前置仓','Evaluate the Salalah hub')},{intent:'brief',label:pair('总结已采纳方案','Summarize adopted decisions')}],
}
export async function buildCopilotReply(state:AppState, question:string, intent?:string):Promise<CopilotMessage> {
  const lang=state.language
  const t=translator(lang)
  const selected=state.events.filter(event=>state.selectedEventIds.includes(event.id))
  const impacted=uniqueLanes(deriveSelectedImpacts(state.events,state.selectedEventIds))
  const branch=state.simulation.flatMap(round=>round.branches).find(item=>item.id===state.branchId)??state.simulation[2].branches[0]
  const mentioned=question.match(/@([\w:-]+)/g)?.map(match=>match.slice(1))??[]
  const mentionedLane=mentioned.find(id=>id in laneById)
  const mentionedEvent=state.events.find(event=>mentioned.includes(event.id))
  const lane=mentionedLane??state.laneId
  const track=t((['mostLikely','strategic','tail'] as const)[branch.track])
  const action=(id:string,label:Localized,act:CopilotAction)=>({id,label:label[lang],action:act})
  const next=(stage:Stage)=>action('stage'+stage,pair(stage===2?'打开影响推演':'打开决策推演',stage===2?'Open impact simulation':'Open Decision Lab'),{type:'stage',stage})
  const run=action('run',pair('重新推演','Run simulation'),{type:'run'})
  const select=action('select',pair('勾选三项核心事件','Select three key events'),{type:'events',ids:state.events.slice(0,3).map(event=>event.id)})
  const mentionedStrategy=strategies.find(strategy=>mentioned.includes(strategy.anchor)||mentioned.includes(strategy.id))??strategies[0]
  const node=action('node',pair(`启用${mentionedStrategy.title.zh}`,`Enable ${mentionedStrategy.title.en}`),{type:'node',id:mentionedStrategy.id})
  const topic=intent??(
    /重跑|重新|rerun|re-run|run simulation/.test(question.toLowerCase())?'run':
    /勾选|选中|select/.test(question.toLowerCase())&&/事件|event/.test(question.toLowerCase())?'select':
    /采纳方案|brief|summary of dec|adopted|已采纳/.test(question.toLowerCase())?'brief':
    /库存|缺货|inventory|stock|warehouse/.test(question.toLowerCase())&&!/塞拉莱|salalah/.test(question.toLowerCase())?'inventory':
    /节点|塞拉莱|salalah|what.if|fujairah hub|node/.test(question.toLowerCase())||mentionedStrategy!==strategies[0]?'nodes':
    /线路|lanes|expos/.test(question.toLowerCase())&&state.stage===1?'lanes':
    /线路|运价|route|lane|detour|绕行/.test(question.toLowerCase())||mentionedLane?'routes':
    /分支|延误|概率|delay|branch|probability/.test(question.toLowerCase())?'branch':
    /风险|新闻|事件|risk|news|event/.test(question.toLowerCase())||mentionedEvent?'risks':
    'context'
  )
  const query=currentRouteQuery(state,lane)
  const comparison=topic==='routes'?await multimodalDataService.compare(query):undefined
  const candidates=comparison?buildCompareModel(comparison).disruptedRoutes:[]
  const best=candidates.filter(route=>!query.via.length||route.compareRole==='via').sort((a,b)=>a.metrics.transitDays-b.metrics.transitDays)[0]
  const title=best?routeTitle(best):undefined
  const adopt=best&&title&&action('adopt',pair(`采纳 ${title.zh}`,`Adopt ${title.en}`),{type:'route',query,option:decisionSignature(best)})
  const atRisk=warehouses.filter(w=>branch.dos[w.id]<w.safetyStock!)
  const context=pair(`当前已选 ${selected.length} 个事件，涉及 ${impacted.length} 条线路。`,`You have ${selected.length} selected events covering ${impacted.length} lanes.`)
  const evaluated=computeResilience([...new Set([...state.strategies,mentionedStrategy.id])],branch.dos,branch.delay)
  const result=computeResilience(state.strategies,branch.dos,branch.delay)
  const branchSummary=pair(`「${track}」概率 ${branch.probability}%，预计延误 ${branch.delay} 天，增加成本 USD ${branch.cost.toLocaleString('en-US')}。`,`The ${track.toLowerCase()} branch has a ${branch.probability}% probability, ${branch.delay} days of delay, and US$${branch.cost.toLocaleString('en-US')} in extra cost.`)
  const highest=selected[0]??state.events[0]
  const topThree=state.events.slice(0,3)
  const outcomes={
    risks:{answer:mentionedEvent?mentionedEvent.summary:pair(`${context.zh} 最高风险信号是${highest.title.zh}（${highest.score}/100）。${highest.summary.zh}`,`${context.en} The highest-scoring signal is ${highest.title.en} (${highest.score}/100). ${highest.summary.en}`),actions:[select,next(2)],entities:[(mentionedEvent??highest).id]},
    select:{answer:pair(`三项核心事件覆盖${topThree.map(e=>e.shortLabel?.zh??e.title.zh).join('、')}。可以将它们一起带入推演。`,`The three core events cover ${topThree.map(e=>e.shortLabel?.en??e.title.en).join(', ')}. You can simulate them together.`),actions:[select,next(2)],entities:topThree.map(event=>event.id)},
    lanes:{answer:pair(`${context.zh} ${impacted.length?'优先核对 '+impacted.slice(0,3).join('、')+'。':''}`,`${context.en} ${impacted.length?'Review '+impacted.slice(0,3).join(', ')+' first.':''}`),actions:[next(2),next(3)],entities:impacted.slice(0,3)},
    branch:{answer:branchSummary,actions:[run,next(3)],entities:selected.slice(0,3).map(event=>event.id)},
    run:{answer:pair(`引擎将依据 ${selected.length} 个事件和 ${state.personas.filter(p=>p.enabled).length} 个启用的人设重算三轮概率、库存和收益。`,`The engine will recalculate three rounds of probabilities, inventory and payoffs using ${selected.length} events and ${state.personas.filter(p=>p.enabled).length} enabled personas.`),actions:[run],entities:[]},
    inventory:{answer:pair(atRisk.length?`该分支低于安全库存的仓库：${atRisk.map(w=>`${anchors[w.id].name.zh} ${branch.dos[w.id]} DOS`).join('、')}。`:'该分支下所有仓库均达到安全库存。',atRisk.length?`Warehouses below safety stock: ${atRisk.map(w=>`${anchors[w.id].name.en} (${branch.dos[w.id]} DOS)`).join(', ')}.`:'Every warehouse meets its safety-stock threshold in this branch.'),actions:[next(3)],entities:atRisk.map(w=>w.id)},
    routes:{answer:best&&title?pair(
      `${planLabel(query,'zh')} 当前最快的可用方案是 ${title.zh}，预计 ${best.metrics.transitDays.toFixed(1)} 天，时效变化 ${formatDeltaDays(best.deltaDays,'zh')}，成本比 ${formatCostMultiplier(best.costMultiplier)}。${best.modeled?'此线路为估算。':''}`,
      `The fastest available option for ${planLabel(query,'en')} is ${title.en} at ${best.metrics.transitDays.toFixed(1)} days. Lead-time change ${formatDeltaDays(best.deltaDays,'en')}, cost ratio ${formatCostMultiplier(best.costMultiplier)}.${best.modeled?' This route is estimated.':''}`,
    ):pair('当前避让条件下无可用替代线路。','No alternative satisfies the current avoidance settings.'),actions:adopt?[adopt,next(3)]:[next(3)],entities:[lane]},
    nodes:{answer:pair(`加入${mentionedStrategy.title.zh}后，韧性评分由当前 ${result.afterScore} 变为 ${evaluated.afterScore}，预计 SLA 为 ${evaluated.afterSla}%。`,`With ${mentionedStrategy.title.en}, the resilience score moves from ${result.afterScore} to ${evaluated.afterScore} and estimated SLA is ${evaluated.afterSla}%.`),actions:[node,next(3)],entities:[mentionedStrategy.anchor]},
    brief:{answer:pair(`当前包包含 ${Object.keys(state.adoptedRoutes).length} 条采纳线路和 ${state.strategies.length} 项节点策略。仓网韧性评分为 ${result.afterScore}，季度净收益估算 USD ${result.quarterlyNet.toLocaleString('en-US')}。`,`The package contains ${Object.keys(state.adoptedRoutes).length} adopted routes and ${state.strategies.length} node strategies. Network resilience is ${result.afterScore}, with an estimated net quarterly benefit of US$${result.quarterlyNet.toLocaleString('en-US')}.`),actions:[next(3)],entities:[...Object.keys(state.adoptedRoutes),...strategies.filter(strategy=>state.strategies.includes(strategy.id)).map(strategy=>strategy.anchor)]},
    context:{answer:pair(`${context.zh} ${branchSummary.zh} 你可以询问具体事件、仓库库存、线路选择或节点策略。`,`${context.en} ${branchSummary.en} Try asking about an event, warehouse stock, route choice or node strategy.`),actions:state.stage===1?[next(2)]:[next(3)],entities:[lane]},
  }
  const outcome=outcomes[topic as keyof typeof outcomes]??outcomes.context
  return {id:crypto.randomUUID(),role:'assistant',text:outcome.answer[lang],
    trace:pair(`读取阶段、${selected.length} 个事件、当前分支与 ${state.avoidedAnchors.length} 个避让点，并核对情景模型。`,`Loaded the active stage, ${selected.length} selected events, the selected branch and ${state.avoidedAnchors.length} avoidance settings. Evaluated the local scenario model.`)[lang],
    entities:outcome.entities,actions:outcome.actions}
}

export function CopilotPanel({state,close,send,execute}:{
  state:AppState;close:()=>void;send:(question:string,intent?:string)=>void;execute:(action:CopilotAction)=>Promise<boolean>
}) {
  const t=translator(state.language)
  const [input,setInput]=useState('')
  const [mention,setMention]=useState(false)
  const [completed,setCompleted]=useState<string[]>([])
  const [pending,setPending]=useState<string[]>([])
  const [failed,setFailed]=useState<string[]>([])
  const body=useRef<HTMLDivElement>(null)
  const entry=useRef<HTMLInputElement>(null)
  useEffect(()=>{body.current?.scrollTo({top:body.current.scrollHeight,behavior:'smooth'})},[state.messages.length,state.copilotOpen])
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();if(!input.trim())return;send(input.trim());setInput('');setMention(false)}
  const insert=(id:string)=>{
    setInput(text=>[text.replace(/@[\w:-]*$/,'').trimEnd(),`@${id} `].filter(Boolean).join(' '))
    setMention(false)
    entry.current?.focus()
  }
  const entities=[...new Set([state.laneId,...state.selectedEventIds,'port:OMSLL','port:AEFJR','city:NLAMS'])]
  return <aside className={`copilot-panel ${state.copilotOpen?'open':''}`} aria-label="Copilot AI" inert={!state.copilotOpen}>
    <header><span className="copilot-avatar"><Sparkles size={18}/></span><div><h2>Copilot AI</h2><small>{t('scenarioAssistant')}</small></div><button className="icon-button" aria-label={t('close')} onClick={close}><X size={19}/></button></header>
    <div className="copilot-context"><span>{t('context')}</span><div className="chip-row"><Badge tone="violet">{t((['stage1','stage2','stage3'] as const)[state.stage-1])}</Badge><Badge>{state.selectedEventIds.length} {t('eventsSelected')}</Badge><Badge><span className="code">{state.laneId}</span></Badge></div></div>
    <div className="copilot-body" ref={body} aria-live="polite">
      <div className="chat-message assistant"><p>{t('copilotIntro')}</p></div>
      {state.messages.map(message=><div key={message.id} className={`chat-message ${message.role}`}>
        {message.trace&&<details className="thinking-trace"><summary><BrainCircuit size={14}/>{t('thinking')}<ChevronDown size={13}/></summary><p>{message.trace}</p></details>}
        <p>{message.text}</p>
        {message.entities?.length?<div className="chip-row">{message.entities.map(entity=><button key={entity} className="chip entity" onClick={()=>insert(entity)}>@{entity}</button>)}</div>:null}
        {message.actions?.map(item=>{const key=message.id+item.id;const done=completed.includes(key);const blocked=item.action.type==='run'&&(!state.selectedEventIds.length||state.runProgress!==null);return <button key={key} className="button chat-action" disabled={done||blocked||pending.includes(key)} onClick={async()=>{
          setPending(keys=>[...keys,key])
          setFailed(keys=>keys.filter(id=>id!==key))
          const success=await execute(item.action).catch(()=>false)
          if(success)setCompleted(keys=>[...keys,key])
          else setFailed(keys=>[...keys,key])
          setPending(keys=>keys.filter(id=>id!==key))
        }}>{done?t('implemented'):failed.includes(key)?(state.language==='zh'?'操作未应用 · 重试':'Action failed · Retry'):item.label}<ArrowRight size={13}/></button>})}
      </div>)}
    </div>
    <div className="copilot-prompts">{prompts[state.stage].map(prompt=><button className="chip" key={prompt.intent} onClick={()=>send(prompt.label[state.language],prompt.intent)}><ArrowDownRight size={12}/>{prompt.label[state.language]}</button>)}</div>
    <form className="chat-form" onSubmit={submit}>
      {mention&&<div className="mention-list">{entities.filter(id=>id.toLowerCase().includes((input.match(/@([\w:-]*)$/)?.[1]??'').toLowerCase())).map(id=><button type="button" key={id} className="chip entity" onClick={()=>insert(id)}>@{id}</button>)}</div>}
      <button type="button" className="icon-button" aria-expanded={mention} aria-label="@entity" onClick={()=>{setMention(!mention);entry.current?.focus()}}><AtSign size={17}/></button>
      <input ref={entry} aria-label={t('ask')} placeholder={t('ask')} value={input} onChange={event=>{setInput(event.target.value);setMention(/@[\w:-]*$/.test(event.target.value))}}/>
      <button className="icon-button send-button" aria-label={t('send')} disabled={!input.trim()}><Send size={16}/></button>
    </form>
  </aside>
}
