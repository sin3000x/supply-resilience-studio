import { demoOntology, demoPersonas } from '../data/mirofishDemo'
import { fir, hormuz, mandeb, suez } from '../data/demoScenario'
import { pair as p } from '../i18n'
import { createId } from '../id'
import type {
  AgentPersona, AgentStance, CostPressure, Likelihood, Localized, OntologyGraph, RiskEvent,
  SimulationBranch, SimulationResult, SimulationRound, SimulationTrack, WarehouseImpact,
} from '../types'
import { networkExposure, nodeLanes } from './simulationContext'

export interface SimulationRequest {
  events: RiskEvent[]
  personas: AgentPersona[]
}

export interface SimulationRunOptions {
  signal?: AbortSignal
  onProgress?: (completedRounds: number) => void
}

export interface AgentInterview { answer: Localized }
export interface MirofishSimulationProvider {
  getOntologyGraph(signal?: AbortSignal): Promise<OntologyGraph>
  getAgentPersonas(signal?: AbortSignal): Promise<AgentPersona[]>
  runSimulation(request: SimulationRequest, options?: SimulationRunOptions): Promise<SimulationResult>
  interrogateAgent?(sessionId: string, agentId: string, question: string, signal?: AbortSignal): Promise<AgentInterview>
}

const tracks: SimulationTrack[] = ['baseline', 'proactive', 'compound']
const windows = ['T+48h', 'T+7d', 'T+14d']
const titles = [p('首轮冲击', 'Initial shock'), p('级联传导', 'Cascading impact'), p('网络演化', 'Network outcome')]
const activeNodes = demoPersonas.map(persona => persona.id)
const stanceIndex: Record<AgentStance, number> = { conservative: 0, balanced: 1, aggressive: 2 }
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
    fallbackOpen: (targetId: string) => graph.edges.some(edge =>
      edge.type === 'FALLBACK_FOR' && edge.target === targetId && !exposure.affected.has(edge.source)),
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

function warehouseImpacts(graph: OntologyGraph, facts: ScenarioFacts, track: SimulationTrack, round: number, secured: boolean) {
  return graph.nodes.filter(node => node.type === 'warehouse' && node.inventoryAnchor).map((node): WarehouseImpact => {
    if (!facts.warehouseAffected(node.id)) return {
      entityId: node.id, inventoryAnchor: node.inventoryAnchor, warehouse: node.name, level: 'healthy',
      reason: p('当前冲击未传导至其补货通道。', 'The selected disruptions do not reach its replenishment links.'),
    }
    const level = round === 1 && track !== 'compound' || track === 'proactive' && secured && round === 3
      ? 'healthy' : round === 3 && (track === 'compound' || !secured && (facts.gulf || facts.redSea)) ? 'redline' : 'warning'
    return {
      entityId: node.id, inventoryAnchor: node.inventoryAnchor, warehouse: node.name, level,
      reason: level === 'redline' ? p('连续错失补货窗口，开始限制常规分拨。', 'Repeated missed replenishment windows force limits on routine distribution.')
        : level === 'warning' ? p('到货窗口后移，消耗现有缓冲库存。', 'Slipped arrivals draw down the available buffer.')
        : round === 1 ? p('补货受阻，首轮由现有库存吸收。', 'Existing stock absorbs the initial replenishment disruption.')
        : p('优先补货与分批接驳稳定核心库存。', 'Priority replenishment and staged relays stabilize critical stock.'),
    }
  })
}

function simulateBranch(graph: OntologyGraph, request: SimulationRequest, facts: ScenarioFacts, track: SimulationTrack,
  round: number, previous?: SimulationBranch): SimulationBranch {
  const id = `r${round}-${track}`
  const enabled = request.personas.filter(persona => persona.enabled && graph.nodes.some(node => node.id === persona.entityId))
  const affectedNodes = enabled.filter(persona => request.events.length && (
    facts.exposed(persona.entityId) || facts.warehouseAffected(persona.entityId) ||
    persona.entityId === 'south' ||
    (persona.entityId === 'yantian' || persona.entityId === 'sea-fast') && (facts.redSea || facts.gulf || facts.port) ||
    persona.entityId === 'gulf-air' && (facts.air || facts.redSea || facts.gulf) ||
    persona.entityId === 'eu-broker' && (facts.redSea || facts.port) ||
    (persona.entityId === 'fujairah' || persona.entityId === 'salalah') && facts.gulf
  ))
  const priorActions = new Map(previous?.decisions.map(decision => [decision.personaId, decision.action]))
  const alternativeOpen = facts.fallbackOpen('jebel') || facts.fallbackOpen('gulf-air') || facts.fallbackOpen('sea-watch')
  const decisionInputs = affectedNodes.map(persona => {
    const stance = stanceIndex[persona.stance]
    // The first playbook item is the hold action. A previous hold does not count as a capacity commitment.
    const prior = priorActions.get(persona.id)
    const committed = !!prior && prior.en !== persona.actionSpace[0].en
    const blocked = ((persona.entityId === 'jafza' || persona.entityId === 'jebel') && !facts.fallbackOpen('jebel')) ||
      (persona.entityId === 'sea-fast' && !facts.fallbackOpen('sea-watch')) ||
      ((persona.entityId === 'gulf-air' || persona.entityId === 'dxb') && track === 'compound' && facts.air)
    let actionIndex = stance
    if (blocked || track === 'compound' && stance === 1 && round === 3) actionIndex = 0
    if (track === 'baseline' && round === 1 && stance === 1) actionIndex = 0
    if (track === 'proactive' && committed && !blocked && (persona.entityId === 'sea-fast' || persona.entityId === 'gulf-air' || persona.entityId === 'fujairah' || persona.entityId === 'salalah')) actionIndex = 2
    const action = persona.actionSpace[actionIndex] ?? persona.actionSpace[0]
    return { persona, action, actionIndex, blocked }
  })
  const initiative = decisionInputs.some(item => item.actionIndex === 2)
  const acts = (entityId: string) => decisionInputs.some(item => item.persona.entityId === entityId && item.actionIndex > 0)
  const relief = (facts.redSea || facts.air) && (acts('sea-fast') || acts('gulf-air')) ||
    facts.gulf && (acts('jafza') || acts('fujairah') || acts('salalah') || acts('gulf-air'))
  const handoffNodes = facts.redSea
    ? ['south', 'sea-fast', 'rotterdam', 'eu-broker']
    : facts.gulf ? ['south', 'jafza', 'fujairah', 'gulf-air']
    : facts.air ? ['south', 'dxb', 'gulf-air']
    : ['south', 'yantian', 'eu-broker']
  const candidatePlan = alternativeOpen && handoffNodes.every(acts) && (relief || facts.port)
  const gulfSlots = facts.gulf && (acts('jafza') || acts('fujairah') || acts('salalah')) && facts.fallbackOpen('jebel')
  const ready = candidatePlan && (acts('benelux') || acts('rotterdam') || gulfSlots || acts('yantian')) && (round > 1 || initiative)
  const compoundExposure = [facts.redSea, facts.gulf, facts.air].filter(Boolean).length > 1 || (facts.market && facts.port)
  const needed = new Set([...handoffNodes, ...(facts.gulf ? ['jebel', 'jafza'] : []), ...(facts.redSea ? ['benelux'] : [])])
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
  const missing = activeNodes.filter(nodeId => needed.has(nodeId) && !enabled.some(persona => persona.entityId === nodeId))
  const held = decisionInputs.filter(item => item.actionIndex === 0)
  const pending = held.map(item => item.persona.role)
  const unstaffed = demoPersonas.filter(persona => missing.includes(persona.id)).map(persona => persona.role)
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
    conflict: track === 'compound' && (nodes.has('jafza') || nodes.has('jebel')) && (nodes.has('fujairah') || nodes.has('salalah'))
      ? p('迪拜 JAFZA 保税仓要求优先补货，但霍尔木兹受限叠加湾外缓冲仓与跨境车队时窗收紧。', 'Dubai JAFZA bonded warehouse requires priority replenishment while Hormuz limits tighten outside-Gulf buffer slots and cross-border trucking windows.')
      : nodes.has('rotterdam') || nodes.has('eu-broker') || nodes.has('benelux')
        ? p('出口港与绕航船司希望尽早装船，欧洲卸港泊位、AEO 查验队列及保税联运仓周转仍需错峰协调。', 'Origin ports and diversion carriers push for early loading while European discharge berths, AEO inspection queues and bonded warehouse turnarounds require slot coordination.')
        : p('上游供应节点希望尽快发运，下游枢纽港口与承运节点仍需核对可用舱位、空域批复及单证窗口。', 'Upstream supply nodes push for immediate dispatch while destination hubs and carriers verify slots, airspace permits and customs windows.'),
    resolution: ready && track === 'proactive'
      ? p('仅将齐单核心 SKU 批次分配至已确认的绕航与湾外接驳通道，常规货保留原长约船期排队。', 'Route only documented critical SKU lots onto confirmed diversion and outside-Gulf relay slots while retaining contracted sailings for routine cargo.')
      : p('优先守住各仓安全库存红线与核心承诺订单；未获保险航段、超限空域及未确认转关节点继续等待窗口。', 'Protect warehouse safety-stock floors and committed core orders; hold uninsured legs, restricted airspace and unconfirmed bonded transfers until windows clear.'),
  } : undefined
  const costPressure: CostPressure = !request.events.length ? 'low' : track === 'compound' && (compoundExposure || facts.market)
    ? 'extreme' : facts.redSea || (track === 'proactive' && ready) || facts.market ? 'high' : facts.gulf || facts.air || facts.port ? 'medium' : 'low'
  return {
    id, track, likelihood, ...timing(facts, track, ready && acts('gulf-air')), costPressure,
    assessment: request.events.length ? assessment : undefined,
    warehouses: warehouseImpacts(graph, facts, track, round, ready), summary, decisions, negotiation,
  }
}

export class DemoMirofishProvider implements MirofishSimulationProvider {
  async getOntologyGraph() { return demoOntology }
  async getAgentPersonas() { return demoPersonas }

  async runSimulation(request: SimulationRequest, { signal, onProgress }: SimulationRunOptions = {}): Promise<SimulationResult> {
    const rounds: SimulationRound[] = []
    const facts = scenarioFacts(request.events, demoOntology)
    for (const [index, window] of windows.entries()) {
      await wait(request.events.length ? 180 : 0, signal)
      const round = index + 1
      const branches = tracks.map(track =>
        simulateBranch(demoOntology, request, facts, track, round, rounds.at(-1)?.branches.find(branch => branch.track === track)))
      rounds.push({ round, window, title: titles[index], branches })
      onProgress?.(round)
    }
    return { sessionId: createId(), rounds }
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
