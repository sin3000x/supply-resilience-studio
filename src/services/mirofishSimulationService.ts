import { adaptMirofishDataset, type MirofishStudioOverlay } from './mirofishAdapter'
import { anchors, fir, hormuz, lanes, mandeb, sites, suez, topLanes, warehouses } from './scenarioCatalog'
import {
  buildRouteCompareFallbackTool,
  runLiveRouteCompareTool,
  runNodeResilienceTool,
} from './agentToolsService'
import type { MirofishEvidenceFile, MirofishGraphFile, MirofishSnapshotFile } from '../types/mirofish'
import { pair as p } from '../i18n'
import { createId } from '../id'
import type {
  AgentPersona, AgentStance, AgentToolCall, CostPressure, ImpactReportDocument, Likelihood, Localized, OasisActionType, OasisPost,
  OasisRoundMetric, OasisSimulationTrace, OntologyGraph, RiskEvent, SimulationBranch,
  SimulationResult, SimulationRound, SimulationTrack, WarehouseImpact,
} from '../types'
import { formatDelay, networkExposure, nodeLanes } from './simulationContext'

export interface SimulationRequest {
  events: RiskEvent[]
  personas: AgentPersona[]
  scenarioBrief?: string
}

export interface SimulationRunOptions {
  signal?: AbortSignal
  onProgress?: (completedRounds: number) => void
}

export interface AgentInterview { answer: Localized; toolCall?: AgentToolCall }
export interface MirofishSimulationProvider {
  getOntologyGraph(signal?: AbortSignal): Promise<OntologyGraph>
  getAgentPersonas(signal?: AbortSignal): Promise<AgentPersona[]>
  getImpactReport?(signal?: AbortSignal): Promise<ImpactReportDocument | null>
  runSimulation(request: SimulationRequest, options?: SimulationRunOptions): Promise<SimulationResult>
  interrogateAgent?(sessionId: string, agentId: string, question: string, signal?: AbortSignal): Promise<AgentInterview>
}

const tracks: SimulationTrack[] = ['baseline', 'proactive', 'compound']
const windows = ['T+48h', 'T+7d', 'T+14d']
const titles = [p('首轮冲击', 'Initial shock'), p('级联传导', 'Cascading impact'), p('网络演化', 'Network outcome')]
const stanceIndex: Record<AgentStance, number> = { opposing: 0, observer: 0, neutral: 1, supportive: 2 }
const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  signal?.throwIfAborted()
  const cancel = () => {
    clearTimeout(timer)
    reject(signal?.reason)
  }
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', cancel)
    resolve()
  }, ms)
  signal?.addEventListener('abort', cancel, { once: true })
})

function scenarioFacts(events: RiskEvent[], graph: OntologyGraph) {
  const operational = events.filter(event => event.channel !== 'market')
  const closures = new Set(operational.flatMap(event => event.avoidance))
  const exposure = networkExposure(graph, operational)
  const laneIds = new Set(operational.flatMap(event => event.lanes.filter(lane => lane.exposure === 'must' || lane.exposure === 'main').map(lane => lane.id)))
  return {
    redSea: closures.has(suez) || closures.has(mandeb),
    gulf: closures.has(hormuz),
    air: closures.has(fir),
    port: operational.some(event => event.channel === 'maritime' || event.channel === 'weather' && event.anchors.some(anchor => anchor.startsWith('port:'))),
    market: events.some(event => event.channel === 'market'),
    exposed: (id: string) => exposure.affected.has(id),
    warehouseAffected: (id: string) => {
      const node = graph.nodes.find(item => item.id === id)!
      return exposure.affected.has(id) || nodeLanes(graph, node).some(lane => laneIds.has(lane))
    },
    fallbackOpen: (portId: string) =>
      graph.nodes.some(node => node.id === portId && node.type === 'port' && node.props?.outside_hormuz === true && !exposure.affected.has(node.id)),
    outsideHormuzOpen: () =>
      graph.nodes.some(node => node.type === 'port' && node.props?.outside_hormuz === true && !exposure.affected.has(node.id)),
  }
}
type ScenarioFacts = ReturnType<typeof scenarioFacts>

function timing(facts: ScenarioFacts, track: SimulationTrack, proactive: boolean): Pick<SimulationBranch, 'delayDays' | 'delayBasis'> {
  if (facts.redSea && !(track === 'proactive' && proactive)) return track === 'compound' ? {
    delayDays: [14, 18],
    delayBasis: p('好望角绕航叠加卸港班期或泊位错失。', 'Cape diversion compounded by a missed discharge window or berth.'),
  } : {
    delayDays: [8, 12],
    delayBasis: p('绕行好望角增加远洋航程，采用额外航行天数的情景区间。', 'Scenario range for additional sailing time around the Cape of Good Hope.'),
  }
  if (facts.gulf || (facts.redSea && proactive)) return track === 'compound' ? {
    delayDays: [5, 9],
    delayBasis: p('改靠湾外码头，叠加车队排队与跨境查验。', 'Outside-Gulf discharge plus truck queues and border inspections.'),
  } : {
    delayDays: [2, 5],
    delayBasis: facts.redSea
      ? p('核心批次转用有舱位的空运与保税接驳；常规海运仍走绕航。', 'Priority cargo uses available air and bonded relay capacity. Regular ocean freight still diverts.')
      : p('改靠湾外港后安排卸货、转关与公路接驳。', 'Allows for discharge, customs transit and trucking from an outside-Gulf port.'),
  }
  if (facts.air || facts.port) return {
    delayDays: track === 'compound' ? [3, 6] : [1, 3],
    delayBasis: facts.air
      ? p('空域绕飞与改订货班，区间含候补时隙等待。', 'Airspace detours and rebooking, including wait time for alternate slots.')
      : p('港口拥堵下等待可用靠泊窗口和下一班接驳。', 'Port congestion pushes cargo to the next berth and feeder window.'),
  }
  return { delayDays: [0, 0], delayBasis: p('现有事件未触发具体改航或换班。', 'The current inputs trigger no diversion or schedule change.') }
}

function warehouseImpacts(
  graph: OntologyGraph,
  facts: ScenarioFacts,
  track: SimulationTrack,
  round: number,
  secured: boolean,
  delayDays: [number, number],
) {
  const unit = graph.meta?.units?.quantity || '箱'
  return graph.nodes.filter(node => node.type === 'warehouse' && node.inventoryAnchor).map((node): WarehouseImpact => {
    const affected = facts.warehouseAffected(node.id)
    const level = !affected ? 'healthy'
      : round === 1 && track !== 'compound' || track === 'proactive' && secured && round === 3
        ? 'healthy' : round === 3 && (track === 'compound' || !secured && (facts.gulf || facts.redSea)) ? 'redline' : 'warning'
    const baseline = warehouses.find(w => w.anchor === node.inventoryAnchor)
    const weeklyDemand = typeof node.props?.weekly_demand === 'number' && node.props.weekly_demand > 0
      ? node.props.weekly_demand
      : undefined
    const estDos = baseline
      ? (level === 'redline' ? baseline.safetyStock : level === 'warning' ? baseline.safetyStock + 2 : baseline.dos)
      : undefined

    let metricsZh = ''
    let metricsEn = ''
    if (baseline && estDos !== undefined) {
      metricsZh = `预计水位 ${estDos} 天（安全红线 ${baseline.safetyStock} 天${weeklyDemand ? `，周需求 ${weeklyDemand} ${unit}` : ''}）`
      metricsEn = `Est. ${estDos}d DOS (safety floor ${baseline.safetyStock}d${weeklyDemand ? `, ${weeklyDemand}/wk demand` : ''})`
    } else if (weeklyDemand) {
      metricsZh = `周需求 ${weeklyDemand} ${unit}`
      metricsEn = `Weekly demand ${weeklyDemand}`
    }
    if (affected && delayDays[1] > 0) {
      metricsZh = `${metricsZh ? `${metricsZh}，` : ''}补货预计延误 ${formatDelay(delayDays, 'zh')}`
      metricsEn = `${metricsEn ? `${metricsEn}, ` : ''}replenishment delay ${formatDelay(delayDays, 'en')}`
    }

    const baseReason = !affected
      ? p('当前冲击未传导至其补货通道。', 'The selected disruptions do not reach its replenishment links.')
      : level === 'redline' ? p('连续错失补货窗口，开始限制常规分拨。', 'Repeated missed replenishment windows force limits on routine distribution.')
        : level === 'warning' ? p('到货窗口后移，消耗现有缓冲库存。', 'Slipped arrivals draw down the available buffer.')
        : round === 1 ? p('补货受阻，首轮由现有库存吸收。', 'Existing stock absorbs the initial replenishment disruption.')
        : p('优先补货与分批接驳稳定核心库存。', 'Priority replenishment and staged relays stabilize critical stock.')

    const reason = metricsZh || metricsEn
      ? p(`${metricsZh}；${baseReason.zh}`, `${metricsEn}. ${baseReason.en}`)
      : baseReason

    return {
      entityId: node.id,
      inventoryAnchor: node.inventoryAnchor,
      warehouse: node.name,
      level,
      reason,
    }
  })
}

function simulateBranch(graph: OntologyGraph, allPersonas: AgentPersona[], request: SimulationRequest, facts: ScenarioFacts, track: SimulationTrack,
  round: number, previous?: SimulationBranch): SimulationBranch {
  const id = `r${round}-${track}`
  const enabled = request.personas.filter(persona => persona.enabled && graph.nodes.some(node => node.id === persona.entityId))
  const affectedNodes = enabled.filter(persona => request.events.length && (
    facts.exposed(persona.entityId) || facts.warehouseAffected(persona.entityId) ||
    persona.entityId === 'FAC_SZ' || persona.entityId === 'LSP_GLOBAL_COORD' ||
    (persona.entityId === 'LSP_SEA_MAIN' || persona.entityId === 'LSP_CN_EXP_CUS') && (facts.redSea || facts.gulf || facts.port) ||
    persona.entityId === 'LSP_AIR_CARGO' && (facts.air || facts.redSea || facts.gulf) ||
    (persona.entityId === 'LSP_GCC_DIST' || persona.entityId === 'LSP_UAE_IMP_CUS' || persona.entityId === 'WH_GCC_OMN') && (facts.gulf || facts.redSea) ||
    (persona.entityId === 'HUB_DXB_JAFZA' || persona.entityId === 'LSP_JAFZA_YARD') && (facts.gulf || facts.air) ||
    persona.entityId === 'HUB_RUH_DC' && (facts.redSea || facts.gulf)
  ))
  const priorActions = new Map(previous?.decisions.map(decision => [decision.personaId, decision.action]))
  const alternativeOpen = facts.fallbackOpen('PORT_FJR') || facts.fallbackOpen('PORT_SLL') || facts.outsideHormuzOpen()
  const decisionInputs = affectedNodes.map(persona => {
    const stance = stanceIndex[persona.stance]
    // The first playbook item is the hold action. A previous hold does not count as a capacity commitment.
    const prior = priorActions.get(persona.id)
    const committed = !!prior && prior.en !== persona.actionSpace[0].en
    const blocked = ((persona.entityId === 'WH_UAE_DXB' || persona.entityId === 'HUB_DXB_JAFZA') && !facts.fallbackOpen('PORT_FJR') && !facts.fallbackOpen('PORT_SLL')) ||
      (persona.entityId === 'LSP_SEA_MAIN' && !facts.outsideHormuzOpen()) ||
      (persona.entityId === 'LSP_AIR_CARGO' && track === 'compound' && facts.air)
    let actionIndex = stance
    if (blocked || track === 'compound' && stance === 1 && round === 3) actionIndex = 0
    if (track === 'baseline' && round === 1 && stance === 1) actionIndex = 0
    if (track === 'proactive' && committed && !blocked && (persona.entityId === 'LSP_GLOBAL_COORD' || persona.entityId === 'LSP_SEA_MAIN' || persona.entityId === 'LSP_AIR_CARGO' || persona.entityId === 'LSP_GCC_DIST' || persona.entityId === 'WH_GCC_OMN')) actionIndex = 2
    const action = persona.actionSpace[actionIndex] ?? persona.actionSpace[0]
    return { persona, action, actionIndex, blocked }
  })
  const initiative = decisionInputs.some(item => item.actionIndex === 2)
  const acts = (entityId: string) => decisionInputs.some(item => item.persona.entityId === entityId && item.actionIndex > 0)
  const relief = (facts.redSea || facts.air) && (acts('LSP_SEA_MAIN') || acts('LSP_AIR_CARGO')) ||
    facts.gulf && (acts('WH_UAE_DXB') || acts('LSP_GCC_DIST') || acts('WH_GCC_OMN') || acts('LSP_AIR_CARGO'))
  const handoffNodes = facts.redSea
    ? ['FAC_SZ', 'LSP_SEA_MAIN', 'HUB_RUH_DC', 'WH_GCC_OMN']
    : facts.gulf ? ['FAC_SZ', 'WH_UAE_DXB', 'LSP_GCC_DIST', 'LSP_AIR_CARGO']
    : facts.air ? ['FAC_SZ', 'HUB_DXB_JAFZA', 'LSP_AIR_CARGO']
    : ['FAC_SZ', 'LSP_SEA_MAIN', 'HUB_DXB_JAFZA']
  const candidatePlan = alternativeOpen && handoffNodes.every(acts) && (relief || facts.port)
  const gulfSlots = facts.gulf && (acts('WH_UAE_DXB') || acts('LSP_GCC_DIST') || acts('WH_GCC_OMN')) && facts.fallbackOpen('PORT_FJR')
  const ready = candidatePlan && (acts('HUB_RUH_DC') || acts('HUB_DXB_JAFZA') || gulfSlots || acts('LSP_GLOBAL_COORD')) && (round > 1 || initiative)
  const compoundExposure = [facts.redSea, facts.gulf, facts.air].filter(Boolean).length > 1 || (facts.market && facts.port)
  const needed = new Set([...handoffNodes, ...(facts.gulf ? ['HUB_DXB_JAFZA', 'WH_UAE_DXB'] : []), ...(facts.redSea ? ['HUB_RUH_DC', 'WH_SA_RUH'] : [])])
  const staffed = [...needed].every(entityId => enabled.some(persona => persona.entityId === entityId))
  const likelihood: Likelihood = !request.events.length ? (track === 'baseline' ? 'high' : 'low')
    : track === 'baseline' ? (ready || candidatePlan && initiative || compoundExposure && !staffed ? 'medium' : 'high')
    : track === 'proactive' ? (ready ? 'high' : candidatePlan && staffed ? 'medium' : 'low')
    : compoundExposure && (!staffed || !relief) ? 'high' : (compoundExposure || !ready && !staffed) && round > 1 ? 'medium' : 'low'
  const decisions = decisionInputs.map(({ persona, action, blocked }) => ({
    personaId: persona.id,
    role: persona.role,
    action,
    redLine: persona.strategicRedLines[0],
    constraint: blocked
      ? p('匹配的替代通道受限，保留现有资源。', 'The matching fallback is unavailable. Hold current resources.')
      : priorActions.get(persona.id)?.en === action.en
        ? p(`延续上一轮安排。${persona.constraints[0].zh}`, `Carries forward the previous round’s action. ${persona.constraints[0].en}`)
        : persona.constraints[0],
  }))
  const advancing = decisionInputs.filter(item => item.actionIndex === 2)
  const activeNodes = allPersonas.map(persona => persona.id)
  const missing = activeNodes.filter(nodeId => needed.has(nodeId) && !enabled.some(persona => persona.entityId === nodeId))
  const held = decisionInputs.filter(item => item.actionIndex === 0)
  const pending = held.map(item => item.persona.role)
  const unstaffed = allPersonas.filter(persona => missing.includes(persona.id)).map(persona => persona.role)
  const staffing = unstaffed.length ? p(
    `未启用节点：${unstaffed.map(role => role.zh).join('、')}。`,
    `Disabled nodes: ${unstaffed.map(role => role.en).join(', ')}.`,
  ) : undefined
  const posture = pending.length
    ? p(`待协调节点：${pending.map(role => role.zh).join('、')}。`, `Pending node coordination: ${pending.map(role => role.en).join(', ')}.`)
    : p('本轮参与节点均已确认可执行动作。', 'All participating nodes have confirmed an executable action.')
  const reservations = advancing.length ? p(
    `${advancing.map(item => item.persona.role.zh).join('、')}提前锁定资源。`,
    `Early capacity locks: ${advancing.map(item => item.persona.role.en).join(', ')}.`,
  ) : undefined
  const assessment = p([reservations?.zh, posture.zh, staffing?.zh].filter(Boolean).join(' '),
    [reservations?.en, posture.en, staffing?.en].filter(Boolean).join(' '))
  const summary = !request.events.length ? p('常规补货维持基线。', 'Routine replenishment stays at baseline.')
    : track === 'baseline' ? [
      p('保护已承诺订单，核对原船期与保险。', 'Protect committed orders and check sailings and insurance.'),
      p('补货延迟传至收货仓，重新安排出库。', 'Delayed receipts reach warehouses and force allocation changes.'),
      p('按延后班期逐批恢复常规补货。', 'Resume replenishment as delayed services arrive.'),
    ][round - 1] : track === 'proactive' ? ready
      ? p('核心货物获得替代班次与接驳窗口。', 'Priority cargo secures alternate departures and relay slots.')
      : p('尝试为核心货物预留替代通道。', 'Seek alternate capacity for priority cargo.')
    : [
      p('叠加冲击压缩出运与备选窗口。', 'Overlapping disruptions squeeze departure and fallback windows.'),
      p('错失接驳窗口，缺口向下游传导。', 'Missed connections push shortages downstream.'),
      p('多轮延误消耗缓冲，转入应急配给。', 'Repeated delays draw down buffers and trigger emergency allocation.'),
    ][round - 1]
  const nodes = new Set(decisions.map(decision => decision.personaId))
  const hasNegotiation = decisions.length > 1
  const negotiation = hasNegotiation ? {
    conflict: track === 'compound' && (nodes.has('WH_UAE_DXB') || nodes.has('HUB_DXB_JAFZA')) && (nodes.has('LSP_GCC_DIST') || nodes.has('WH_GCC_OMN'))
      ? p('迪拜 JAFZA 保税仓要求优先补货，但霍尔木兹受限叠加湾外缓冲仓与跨境车队时窗收紧。', 'Dubai JAFZA bonded warehouse requires priority replenishment while Hormuz limits tighten outside-Gulf buffer slots and cross-border trucking windows.')
      : nodes.has('HUB_RUH_DC') || nodes.has('WH_SA_RUH')
        ? p('出口港与绕航船司希望尽早装船，吉达/塞拉莱卸港泊位、清关查验队列及内陆公路接驳仍需错峰协调。', 'Origin ports and diversion carriers push for early loading while Jeddah/Salalah discharge berths, customs queues and inland relays require slot coordination.')
        : p('上游供应节点希望尽快发运，下游交付中心与物流服务节点仍需核对可用舱位、空域批复及单证窗口。', 'Upstream supply nodes push for immediate dispatch while destination hubs and logistics services verify slots, airspace permits and customs windows.'),
    resolution: ready && track === 'proactive'
      ? p('仅将齐单核心 P1 SKU 批次分配至海湾直供、沙特陆路直供预案与绕飞全货机通道，常规货保留原长约船期排队。', 'Route only documented critical P1 SKU lots onto Gulf/Saudi direct fallback corridors and detour freighters while retaining contracted sailings for routine cargo.')
      : p('优先守住各仓安全库存红线与核心承诺订单；未获保险航段、超限空域及未确认转关节点继续等待窗口。', 'Protect warehouse safety-stock floors and committed core orders; hold uninsured legs, restricted airspace and unconfirmed bonded transfers until windows clear.'),
  } : undefined
  const costPressure: CostPressure = !request.events.length ? 'low' : track === 'compound' && (compoundExposure || facts.market)
    ? 'extreme' : facts.redSea || (track === 'proactive' && ready) || facts.market ? 'high' : facts.gulf || facts.air || facts.port ? 'medium' : 'low'
  const branchTiming = timing(facts, track, ready && acts('LSP_AIR_CARGO'))
  return {
    id, track, likelihood, ...branchTiming, costPressure,
    assessment: request.events.length ? assessment : undefined,
    warehouses: warehouseImpacts(graph, facts, track, round, ready, branchTiming.delayDays), summary, decisions, negotiation,
  }
}

const STANCE_SENTIMENT: Record<AgentStance, number> = {
  supportive: 0.38,
  neutral: 0.02,
  opposing: -0.45,
  observer: -0.12,
}

function buildOasisTrace(
  graph: OntologyGraph,
  request: SimulationRequest,
  facts: ScenarioFacts,
  rounds: SimulationRound[],
): OasisSimulationTrace {
  const enabled = request.personas.filter(persona => persona.enabled && graph.nodes.some(node => node.id === persona.entityId))
  const nodeTypeById = new Map(graph.nodes.map(node => [node.id, node.type]))
  const byId = new Map(enabled.map(persona => [persona.entityId, persona]))
  const posts: OasisPost[] = []
  const roundMetrics: OasisRoundMetric[] = []
  const snapshotId = enabled[0]?.snapshotId ?? 'snap_22f33fa3e873'
  const simulationId = `oasis_${snapshotId.replace(/^snap_/, '')}`

  const activeTags = [
    facts.gulf && '#霍尔木兹海峡',
    facts.redSea && '#红海航道',
    facts.air && '#中东空域绕飞',
    facts.gulf && '#海湾湾外接驳',
    facts.redSea && '#沙特跨境陆运',
    !request.events.length && '#常规基线巡检',
  ].filter((tag): tag is string => Boolean(tag))

  const avoidAnchors = [...new Set(request.events.flatMap(event => event.avoidance))]
  const eventLaneIds = request.events.flatMap(event => event.lanes.map(lane => lane.id))
  const primaryLane =
    (facts.gulf || facts.air) && eventLaneIds.includes('CNSNZ-AEDXB')
      ? 'CNSNZ-AEDXB'
      : facts.redSea && eventLaneIds.includes('CNSNZ-SARUH')
        ? 'CNSNZ-SARUH'
        : eventLaneIds[0] ?? topLanes[0]
  const secondaryLane =
    primaryLane === 'CNSNZ-AEDXB' ? 'CNSNZ-SARUH' : 'CNSNZ-AEDXB'
  const r1Branch = rounds[0]?.branches.find(branch => branch.track === 'proactive') ?? rounds[0]?.branches[0]
  const r2Branch = rounds[1]?.branches.find(branch => branch.track === 'proactive') ?? rounds[1]?.branches[0]

  const clampSentiment = (value: number) => Number(Math.max(-1, Math.min(1, value)).toFixed(2))
  const evTags = (persona: AgentPersona) => (persona.resolvedEvidence ?? []).slice(0, 2).map(ev => `[E${ev.index}]`)
  const hourAt = (persona: AgentPersona, idx: number) => {
    const hours = persona.scenarioOverlay?.active_hours
    const h = hours?.length ? hours[idx % hours.length] : 8 + idx * 2
    return `${String(h).padStart(2, '0')}:00 UTC`
  }

  const pushPost = (
    round: number,
    window: string,
    persona: AgentPersona,
    actionType: OasisActionType,
    content: Localized,
    stance: AgentStance,
    sentimentDelta: number,
    replyTo?: OasisPost,
    extraTags: string[] = [],
    toolCalls?: AgentToolCall[],
  ) => {
    const baseBias = persona.scenarioOverlay?.sentiment_bias ?? STANCE_SENTIMENT[stance]
    const idx = posts.length
    const hashSeed = persona.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + idx * 5 + round * 3
    const baseLikes = actionType === 'endorse' ? 8 : actionType === 'post' ? 6 : actionType === 'veto' ? 5 : 3
    const baseReposts = actionType === 'post' ? 4 : actionType === 'veto' ? 3 : actionType === 'endorse' ? 2 : 1
    const rotatedTags = activeTags.length
      ? [activeTags[idx % activeTags.length], activeTags[(idx + 1) % activeTags.length]]
      : []
    const post: OasisPost = {
      id: `oasis_r${round}_${posts.length + 1}_${persona.id}`,
      round,
      window,
      timestamp: `R${round} · ${hourAt(persona, posts.length)}`,
      authorId: persona.entityId,
      authorName: persona.role,
      userName: persona.userName ?? persona.id.toLowerCase(),
      entityType: nodeTypeById.get(persona.entityId) ?? 'logistics_service',
      mbti: persona.mbti,
      stance,
      actionType,
      replyToPostId: replyTo?.id,
      replyToUserName: replyTo?.userName,
      content,
      evidenceTags: evTags(persona),
      hashtags: [...new Set([...extraTags, ...rotatedTags])].slice(0, 3),
      sentiment: clampSentiment(baseBias + sentimentDelta),
      likes: baseLikes + (hashSeed % 9),
      reposts: baseReposts + (hashSeed % 5),
      ...(toolCalls?.length ? { toolCalls } : {}),
    }
    posts.push(post)
    return post
  }

  const r1Posts: OasisPost[] = []
  const round1 = rounds[0]
  if (round1 && enabled.length) {
    // Round 1: Initial signal broadcast by exposed / key operational agents
    const r1Seeds = ['LSP_SEA_MAIN', 'LSP_AIR_CARGO', 'WH_UAE_DXB', 'WH_SA_RUH', 'FAC_SZ', 'LSP_GLOBAL_COORD']
      .map(id => byId.get(id))
      .filter((persona): persona is AgentPersona => Boolean(persona))
    const r1Actors = r1Seeds.length ? r1Seeds : enabled.slice(0, 5)

    for (const persona of r1Actors) {
      const msg = !request.events.length
        ? p(`当前无高危外部中断，维持基线排班与安全库存巡检。`, `No active disruption signals; maintaining baseline schedule and safety-stock checks.`)
        : persona.entityId === 'LSP_SEA_MAIN'
          ? p(
              `高风险水道战争险核保收紧，已暂停无有效批单的直航订舱，建议评估改靠富查伊拉港与塞拉莱港。`,
              `War-risk underwriting tightened on exposed straits; pausing unendorsed direct bookings and flagging Fujairah / Salalah diversions.`,
            )
          : persona.entityId === 'LSP_AIR_CARGO'
            ? p(
                `受中东空域绕飞通告影响，全货机可用运力折减至 72%，将优先保障 P1 非带电光模块与 RRU。`,
                `Middle East FIR detours cut available freighter capacity to 72%; prioritizing P1 non-DG optical kits and RRU.`,
              )
            : persona.entityId === 'WH_UAE_DXB'
              ? p(
                  `迪拜 JAFZA 保税仓周需求 185 箱，已收紧常规出库配额以守住安全库存红线，申请评估海湾应急直供预案。`,
                  `Dubai JAFZA warehouse (185 boxes/wk demand) tightening routine dispatch to protect safety floors; requesting Gulf direct-supply evaluation.`,
                )
              : persona.entityId === 'FAC_SZ'
                ? p(
                    `深圳供应中心已对 P1 紧急订单启动单证拆单，等待控制塔确认盐田湾外航次与香港全货机配载窗口。`,
                    `Shenzhen Supply Center initiated export split for P1 orders, awaiting Control Tower confirmation on outside-Gulf sailings and HKG freighters.`,
                  )
                : p(
                    `已收到风险事件广播，正在核对节点库存、清关封签与替代通道可用运力。`,
                    `Received disruption broadcast; verifying node buffers, bonded seals, and alternate corridor capacity.`,
                  )
      const toolCalls =
        request.events.length && persona.entityId === 'LSP_SEA_MAIN'
          ? [buildRouteCompareFallbackTool(primaryLane, avoidAnchors, r1Branch, 'r1-route')]
          : undefined
      r1Posts.push(pushPost(1, round1.window, persona, 'post', msg, persona.stance, -0.15, undefined, [], toolCalls))
    }
  }

  const r2Posts: OasisPost[] = []
  const round2 = rounds[1]
  if (round2 && enabled.length) {
    // Round 2: Threaded replies, endorsements, and vetoes around fallback playbooks
    const coord = byId.get('LSP_GLOBAL_COORD') ?? enabled[0]
    const anchorPost = r1Posts[0]
    const coordProposal = pushPost(
      2,
      round2.window,
      coord,
      'reply',
      request.events.length
        ? p(
            `发起协同提案：激活海湾直供预案（富查伊拉 24h 短驳迪拜）与沙特陆路直供预案（塞拉莱—利雅得跨境陆运），P1 急单走香港→迪拜绕飞货机。`,
            `Coordinating fallback proposal: activate Gulf direct relay (Fujairah 24h) & Saudi land bridge (Salalah–Riyadh road), plus HKG→DXB detour freighters for P1 SKUs.`,
          )
        : p(
            `各节点保持标准补货节奏，维持常规海空运力配比。`,
            `All nodes maintain standard replenishment cadence and contracted ocean/air capacity mix.`,
          ),
      coord.stance,
      0.15,
      anchorPost,
      ['#海湾直供预案', '#沙特陆路直供'],
      request.events.length
        ? [
            buildRouteCompareFallbackTool(secondaryLane, avoidAnchors, r2Branch, 'r2-route'),
            runNodeResilienceTool(['fujairah', 'salalah'], r2Branch, 'r2-node'),
          ]
        : undefined,
    )
    r2Posts.push(coordProposal)

    const debaters = ['LSP_GCC_DIST', 'WH_GCC_OMN', 'LSP_UAE_IMP_CUS', 'WH_EG_CAI', 'HUB_DXB_JAFZA', 'LSP_CN_EXP_CUS']
      .map(id => byId.get(id))
      .filter((persona): persona is AgentPersona => Boolean(persona))

    for (const persona of debaters) {
      const action: OasisActionType =
        persona.stance === 'opposing'
          ? 'veto'
          : persona.stance === 'supportive'
            ? 'endorse'
            : 'reply'
      const msg =
        action === 'veto'
          ? p(
              `触发风控否决：${persona.strategicRedLines[0].zh} 未核销替代保税通道前暂缓释放常规配额。`,
              `Red-line veto: ${persona.strategicRedLines[0].en} Holding routine allocations until bonded alternate windows clear.`,
            )
          : action === 'endorse'
            ? p(
                `附议控制塔方案：已预留应急库容与跨境车队循环班次，可立即承接湾外改靠分流货柜。`,
                `Endorsing proposal: overflow bays and cross-border shuttle loops are reserved for outside-Gulf diverted containers.`,
              )
            : p(
                `补充约束：${persona.constraints[0].zh} 需按批次核验单证与边境查验时窗。`,
                `Operational note: ${persona.constraints[0].en} Batch verification of customs filings and border slots required.`,
              )
      const toolCalls =
        request.events.length && (persona.entityId === 'WH_GCC_OMN' || persona.entityId === 'WH_UAE_DXB')
          ? [runNodeResilienceTool(['salalah'], r2Branch, 'r2-wh-node')]
          : undefined
      r2Posts.push(pushPost(2, round2.window, persona, action, msg, persona.stance, action === 'endorse' ? 0.2 : -0.1, coordProposal, [], toolCalls))
    }
  }

  const r3Posts: OasisPost[] = []
  const round3 = rounds[2]
  if (round3 && enabled.length) {
    // Round 3: Consensus convergence & final commitments
    const fallbackViable = facts.fallbackOpen('PORT_FJR') || facts.fallbackOpen('PORT_SLL') || facts.outsideHormuzOpen()
    const closers = ['LSP_GLOBAL_COORD', 'HUB_DXB_JAFZA', 'HUB_RUH_DC', 'WH_UAE_DXB', 'WH_SA_RUH', 'LSP_JAFZA_YARD']
      .map(id => byId.get(id))
      .filter((persona): persona is AgentPersona => Boolean(persona))
    const finalActors = closers.length ? closers : enabled.slice(0, 4)
    const refPost = r2Posts[0] ?? r1Posts[0]

    for (const persona of finalActors) {
      const convergedStance: AgentStance =
        persona.stance === 'opposing' && fallbackViable && request.events.length ? 'neutral' : persona.stance
      const action: OasisActionType = fallbackViable && convergedStance !== 'observer' ? 'endorse' : 'reply'
      const msg = !request.events.length
        ? p(`本轮社交模拟收敛：全网维持常规稳态运行。`, `Simulation converged: network remains in routine steady-state operation.`)
        : fallbackViable
          ? p(
              `共识已达成：锁定富查伊拉/塞拉莱湾外接驳与 P1 空运优先级，守住核心仓安全库存红线。`,
              `Consensus reached: locked Fujairah/Salalah outside-Gulf relays and P1 airfreight priority while protecting warehouse safety floors.`,
            )
          : p(
              `替代口岸窗口受限，继续维持安全库存防守配给并等待下一轮窗口开启。`,
              `Alternate port windows constrained; maintaining defensive safety-stock rationing until next window clears.`,
            )
      r3Posts.push(pushPost(3, round3.window, persona, action, msg, convergedStance, fallbackViable ? 0.25 : -0.2, refPost))
    }
  }

  const roundList = [
    { round: 1, window: 'T+48h', title: p('突发信号广播与初始表态', 'Signal broadcast & initial stances'), items: r1Posts },
    { round: 2, window: 'T+7d', title: p('多方博弈与预案辩论', 'Multi-agent debate & fallback negotiation'), items: r2Posts },
    { round: 3, window: 'T+14d', title: p('共识收敛与协同执行', 'Consensus convergence & execution'), items: r3Posts },
  ]

  for (const r of roundList) {
    const stanceCounts: Record<AgentStance, number> = { supportive: 0, neutral: 0, opposing: 0, observer: 0 }
    for (const post of r.items) stanceCounts[post.stance]++
    const avgSentiment = r.items.length
      ? Number((r.items.reduce((sum, post) => sum + post.sentiment, 0) / r.items.length).toFixed(2))
      : 0
    const headline = r.round === 1
      ? p(`${r.items.length} 个核心 Agent 发布初始风险研判与[E#]证据引用`, `${r.items.length} core agents broadcast initial risk assessments with [E#] citations`)
      : r.round === 2
        ? p(`围绕湾外直供与红线约束产生 ${r.items.filter(i => i.actionType === 'endorse').length} 次附议 / ${r.items.filter(i => i.actionType === 'veto').length} 次否决`, `${r.items.filter(i => i.actionType === 'endorse').length} endorsements & ${r.items.filter(i => i.actionType === 'veto').length} vetoes on fallback playbooks`)
        : p(`立场向协同/稳健收敛，平均情绪指数 ${avgSentiment >= 0 ? '+' : ''}${avgSentiment}`, `Stances converged toward coordinated execution (avg sentiment ${avgSentiment >= 0 ? '+' : ''}${avgSentiment})`)
    roundMetrics.push({
      round: r.round,
      window: r.window,
      title: r.title,
      stanceCounts,
      avgSentiment,
      postCount: r.items.length,
      headline,
    })
  }

  const consensus = !request.events.length
    ? p('当前未勾选外部风险事件，OASIS 群体模拟显示各 Agent 维持常规补货与基线排班。', 'No risk events selected; OASIS simulation shows all agents maintaining routine replenishment.')
    : p(
        `经 3 轮 OASIS 社交博弈（${posts.length} 条交互），控制塔、跨境车队与塞拉莱前置仓对启用海湾直供与沙特陆路直供预案达成多数共识；船司与迪拜保税仓坚持战争险批单与安全库存底线，建议仅对 P1 齐单核心 SKU 放行空运与湾外快驳。`,
        `Across 3 OASIS rounds (${posts.length} interactions), Control Tower, GCC trucking, and Salalah hub reached majority consensus on Gulf/Saudi direct fallback corridors; ocean carrier and Dubai bonded warehouse enforce war-risk and safety-floor red lines, prioritizing documented P1 SKUs.`,
      )

  return { simulationId, snapshotId, posts, roundMetrics, consensus }
}

export class DemoMirofishProvider implements MirofishSimulationProvider {
  private datasetPromise?: Promise<{ ontology: OntologyGraph; personas: AgentPersona[]; impactReport: ImpactReportDocument | null }>

  private async loadDataset(signal?: AbortSignal): Promise<{ ontology: OntologyGraph; personas: AgentPersona[]; impactReport: ImpactReportDocument | null }> {
    signal?.throwIfAborted()
    if (!this.datasetPromise) {
      this.datasetPromise = this.fetchOrFallback().catch(err => {
        this.datasetPromise = undefined
        throw err
      })
    }
    const dataset = await this.datasetPromise
    signal?.throwIfAborted()
    return dataset
  }

  private async fetchOrFallback(): Promise<{ ontology: OntologyGraph; personas: AgentPersona[]; impactReport: ImpactReportDocument | null }> {
    const context = { anchors, lanes, sites }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const base = `${import.meta.env.BASE_URL}data/mirofish`
        const fetchJson = async <T>(file: string): Promise<T> => {
          const res = await fetch(`${base}/${file}`, { cache: 'no-store' })
          if (!res.ok) throw new Error(`HTTP ${res.status} for ${file}`)
          return res.json() as Promise<T>
        }
        const fetchReport = async (): Promise<ImpactReportDocument | null> => {
          try {
            const [reportRes, meta] = await Promise.all([
              fetch(`${base}/report.md`, { cache: 'no-store' }),
              fetchJson<{ filename?: string | null }>('report-meta.json').catch(() => ({ filename: null })),
            ])
            if (!reportRes.ok) return null
            const contentType = reportRes.headers.get('content-type') || ''
            if (contentType.includes('text/html')) return null
            const text = await reportRes.text()
            if (!text.trim() || /^\s*<!doctype html/i.test(text)) return null
            return { filename: meta?.filename || 'report.md', content: text }
          } catch {
            return null
          }
        }
        const [evidence, graph, snapshot, overlay, impactReport] = await Promise.all([
          fetchJson<MirofishEvidenceFile>('evidence.json'),
          fetchJson<MirofishGraphFile>('graph.json'),
          fetchJson<MirofishSnapshotFile>('snapshot.json'),
          fetchJson<MirofishStudioOverlay>('studio-overlay.json').catch(() => ({} as MirofishStudioOverlay)),
          fetchReport(),
        ])
        return { ...adaptMirofishDataset({ evidence, graph, snapshot, overlay }, context), impactReport }
      } catch {
        // Fall back to build-time synced bundle when static files are unavailable
      }
    }
    const { default: fallbackBundle } = await import('../generated/mirofishBundle.json')
    const rawReport = (fallbackBundle as { report?: ImpactReportDocument | null }).report
    const impactReport = rawReport?.content?.trim()
      ? { filename: rawReport.filename || 'report.md', content: rawReport.content }
      : null
    return {
      ...adaptMirofishDataset(
        {
          evidence: fallbackBundle.evidence as unknown as MirofishEvidenceFile,
          graph: fallbackBundle.graph as unknown as MirofishGraphFile,
          snapshot: fallbackBundle.snapshot as unknown as MirofishSnapshotFile,
          overlay: fallbackBundle.overlay as unknown as MirofishStudioOverlay,
        },
        context,
      ),
      impactReport,
    }
  }

  async getOntologyGraph(signal?: AbortSignal) {
    return (await this.loadDataset(signal)).ontology
  }

  async getAgentPersonas(signal?: AbortSignal) {
    return (await this.loadDataset(signal)).personas
  }

  async getImpactReport(signal?: AbortSignal) {
    return (await this.loadDataset(signal)).impactReport
  }

  async runSimulation(request: SimulationRequest, { signal, onProgress }: SimulationRunOptions = {}): Promise<SimulationResult> {
    const { ontology, personas } = await this.loadDataset(signal)
    const rounds: SimulationRound[] = []
    const facts = scenarioFacts(request.events, ontology)
    for (const [index, window] of windows.entries()) {
      await wait(request.events.length ? 180 : 0, signal)
      const round = index + 1
      const branches = tracks.map(track =>
        simulateBranch(ontology, personas, request, facts, track, round, rounds.at(-1)?.branches.find(branch => branch.track === track)))
      rounds.push({ round, window, title: titles[index], branches })
      onProgress?.(round)
    }
    const oasis = buildOasisTrace(ontology, request, facts, rounds)
    return { sessionId: createId(), rounds, oasis }
  }

  async interrogateAgent(_sessionId: string, agentId: string, question: string, signal?: AbortSignal): Promise<AgentInterview> {
    await wait(120, signal)
    const { personas } = await this.loadDataset(signal)
    const persona = personas.find(item => item.id === agentId || item.entityId === agentId)
    if (!persona) {
      return { answer: p(`未找到 Agent ${agentId} 的人设快照。`, `No persona snapshot found for agent ${agentId}.`) }
    }
    const q = question.toLowerCase()
    const topEvidence = persona.resolvedEvidence?.[0]
    const evZh = topEvidence ? `（参考 [E${topEvidence.index}] ${topEvidence.item.title}）` : ''
    const evEn = topEvidence ? ` (citing [E${topEvidence.index}] ${topEvidence.item.title})` : ''

    if (/路径|路线|绕行|改靠|运价|时效|航线|route|detour|lane|cost/.test(q)) {
      const toolCall = await runLiveRouteCompareTool('CNSNZ-AEDXB', [hormuz, mandeb], lanes)
      return {
        answer: p(
          `[${persona.role.zh}] 已调用多式联运路径对比算法：${toolCall.conclusion.zh}${evZh}`,
          `[${persona.role.en}] Executed multimodal route comparison tool: ${toolCall.conclusion.en}${evEn}`,
        ),
        toolCall,
      }
    }
    if (/预案|方案|仓|库存|节点|塞拉莱|富查伊拉|roi|sla|hub|warehouse|plan|action|strategy/.test(q)) {
      const toolCall = runNodeResilienceTool(['fujairah', 'salalah'])
      return {
        answer: p(
          `[${persona.role.zh}] 已调用仓网韧性试算算法评估「富查伊拉 + 塞拉莱」预案：${toolCall.conclusion.zh}${evZh}`,
          `[${persona.role.en}] Executed node resilience estimator for Fujairah + Salalah: ${toolCall.conclusion.en}${evEn}`,
        ),
        toolCall,
      }
    }
    if (/红线|底线|风险|red|risk|veto|block/.test(q)) {
      return {
        answer: p(
          `[${persona.role.zh} · ${persona.stance}] 我的核心底线是：${persona.strategicRedLines[0].zh}。当前执行约束：${persona.constraints[0].zh}${evZh}`,
          `[${persona.role.en} · ${persona.stance}] My strategic red line is: ${persona.strategicRedLines[0].en}. Current constraint: ${persona.constraints[0].en}${evEn}`,
        ),
      }
    }
    if (/建议|动作|预案|方案|action|plan|fallback|switch/.test(q)) {
      const actionIdx = stanceIndex[persona.stance]
      const act = persona.actionSpace[actionIdx] ?? persona.actionSpace[0]
      return {
        answer: p(
          `[${persona.role.zh} · ${persona.mbti ?? 'Agent'}] 基于当前 ${persona.stance} 立场，我建议执行：「${act.zh}」。${evZh}`,
          `[${persona.role.en} · ${persona.mbti ?? 'Agent'}] Given my ${persona.stance} stance, I recommend: "${act.en}".${evEn}`,
        ),
      }
    }
    return {
      answer: p(
        `[${persona.role.zh} · @${persona.userName ?? persona.id}] ${persona.personaText ?? persona.historicalBasis.zh} 若需协同切换，我将优先遵守：${persona.strategicRedLines[0].zh}`,
        `[${persona.role.en} · @${persona.userName ?? persona.id}] ${persona.historicalBasis.en} For any coordinated switch, I will enforce: ${persona.strategicRedLines[0].en}`,
      ),
    }
  }
}

// The gateway maps the supply-chain DTOs to MiroFish's graph, OASIS profiles, job and interview APIs.
export interface SimulationJobCreated { sessionId: string }
export type SimulationJobStatus =
  | { status: 'running'; completedRounds: number }
  | { status: 'completed'; result: SimulationResult }
  | { status: 'failed'; message: string }
export interface AgentInterviewRequest { question: string }

export class HttpMirofishProvider implements MirofishSimulationProvider {
  private readonly baseUrl: string

  constructor(baseUrl: string, private readonly pollIntervalMs = 750, private readonly timeoutMs = 300_000) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  getOntologyGraph(signal?: AbortSignal) { return this.json<OntologyGraph>('/ontology', { signal }) }
  getAgentPersonas(signal?: AbortSignal) { return this.json<AgentPersona[]>('/personas', { signal }) }

  async runSimulation(request: SimulationRequest, options: SimulationRunOptions = {}): Promise<SimulationResult> {
    const timeout = AbortSignal.timeout(this.timeoutMs)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    const { sessionId } = await this.post<SimulationJobCreated>('/simulations', request, signal)
    const path = `/simulations/${encodeURIComponent(sessionId)}`
    for (;;) {
      const job = await this.json<SimulationJobStatus>(path, { signal })
      switch (job.status) {
        case 'completed':
          options.onProgress?.(job.result.rounds.length)
          return job.result
        case 'failed':
          throw new Error(job.message)
        case 'running':
          options.onProgress?.(job.completedRounds)
          await wait(this.pollIntervalMs, signal)
          break
        default:
          throw new Error('Invalid simulation job status')
      }
    }
  }

  interrogateAgent(sessionId: string, agentId: string, question: string, signal?: AbortSignal) {
    const body: AgentInterviewRequest = { question }
    return this.post<AgentInterview>(`/simulations/${encodeURIComponent(sessionId)}/agents/${encodeURIComponent(agentId)}/interview`, body, signal)
  }

  private post<T>(path: string, body: object, signal?: AbortSignal) {
    return this.json<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  }

  private async json<T>(path: string, init: RequestInit): Promise<T> {
    const signal = init.signal ?? AbortSignal.timeout(this.timeoutMs)
    const response = await fetch(this.baseUrl + path, { ...init, signal })
    if (!response.ok) throw new Error(`Simulation API returned HTTP ${response.status} for ${path}`)
    return response.json() as Promise<T>
  }
}

const baseUrl = import.meta.env.VITE_MIROFISH_BASE_URL?.trim()
export const mirofishSimulationService: MirofishSimulationProvider = baseUrl
  ? new HttpMirofishProvider(baseUrl) : new DemoMirofishProvider()
