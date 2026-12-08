import bundle from './generated/referenceBundle.json'
import { recentNewsEvents, snapshotNewsSources, buildWatchlistFromEvents } from './recentNewsSnapshot'
import { deriveSelectedImpacts, deriveSignals } from '../services/riskIntelligenceService'
import { pair } from '../i18n'
import type { AgentPersona, Anchor, Channel, Exposure, LaneImpact, NewsSource, NodeStrategy, OntologyEdge, OntologyNode, ReferenceLane, RiskEvent, SimulationRound, WatchlistKeyword } from '../types'

export const anchors: Record<string, Anchor> = bundle.anchors
export const lanes = bundle.lanes as ReferenceLane[]
export const laneById = Object.fromEntries(lanes.map(lane => [lane.id, lane]))
export const sites = Object.fromEntries(bundle.sites.map(site => [site.id, site.anchor]))
export const reference = bundle.meta
export const avoidanceIds = ['chokepoint:strait-of-hormuz', 'chokepoint:bab-el-mandeb', 'chokepoint:suez-canal', 'airspace:middle-east']
export const [hormuz, mandeb, suez, fir] = avoidanceIds
export const channels: Channel[] = ['maritime', 'policy', 'weather', 'market']
export const exposureRank: Record<Exposure, number> = {must: 4, main: 3, shared: 2, alt_only: 1}
export const stampLabel = (stamp: string) => stamp.slice(5, 16).replace('T', ' ') + ' UTC'
export const severity = (score: number) => score >= 85 ? 'critical' : score >= 75 ? 'high' : 'guarded'

export const events: RiskEvent[] = recentNewsEvents
export const signals = deriveSignals(events)
export const newsSources: NewsSource[] = snapshotNewsSources
export const initialWatchlist: WatchlistKeyword[] = buildWatchlistFromEvents(events)

export const topLanes = ['CNSNZ-AEDXB','CNSNZ-SARUH','CNSNZ-NLAMS','HKHKG-GBLON','CNGGZ-TRIST','CNSNZ-EGCAI']
export const laneLabel = (id: string, lang: 'zh' | 'en') => {
  const lane = laneById[id]
  return lane ? [lane.origin,lane.destination].map(site => anchors[sites[site]]?.name[lang] ?? site.split(':')[1]).join(' → ') : id
}
export const selectedImpacts = (ids: string[], activeEvents: RiskEvent[] = events) => deriveSelectedImpacts(activeEvents, ids)
export const uniqueLanes = (items: LaneImpact[]) => [...new Set(items.map(item => item.id))]
const warehouseData = [
  ['city:AEDXB', 12, 9, 1240, 91], ['city:SARUH', 15, 10, 880, 82],
  ['city:NLAMS', 17, 12, 1480, 78], ['city:GBLON', 20, 12, 1020, 72],
  ['city:PLWAW', 22, 13, 760, 62], ['city:TRIST', 16, 10, 940, 69],
] as const
export const warehouses: OntologyNode[] = warehouseData.map(([anchor,dos,safetyStock,dailyOutbound,exposure]) => ({id:anchor,anchor,layer:3,dos,safetyStock,dailyOutbound,exposure}))
export const nodes: OntologyNode[] = [
  ...['city:CNSNZ','city:HKHKG','city:CNGGZ','city:CNDGG'].map(anchor => ({id:anchor,anchor,layer:0 as const,exposure:22})),
  ...['port:CNYTN','port:CNSHK','airport:SZX','airport:HKG'].map(anchor => ({id:anchor,anchor,layer:1 as const,exposure:46})),
  ...avoidanceIds.map((anchor,index) => ({id:anchor,anchor,layer:2 as const,exposure:[92,89,68,81][index]})),
  ...warehouses,
]
const graphLanes = lanes.flatMap(lane => Object.values(lane.modes).flatMap(data => data.paths.map(path => ({lane:lane.id, chain:[sites[lane.origin],...path.anchors,sites[lane.destination]]}))))
export const edges: OntologyEdge[] = nodes.flatMap(source => nodes.filter(target => target.layer === source.layer + 1).flatMap(target => {
  const shared = [...new Set(graphLanes.filter(({chain}) => chain.includes(source.anchor) && chain.includes(target.anchor)).map(({lane}) => lane))]
  return shared.length ? [{source:source.id,target:target.id,lanes:shared}] : []
}))
export const initialPersonas: AgentPersona[] = [
  ['plan',pair('华南总仓计划总监','South China planning director'),pair('重排出运批次并保护核心 SKU。','Re-sequence dispatches and protect critical SKUs.'),42,88],
  ['dubai',pair('迪拜中东区仓运营官','Dubai warehouse operations lead'),pair('优先守住安全库存与海湾交付。','Protect Gulf deliveries and the safety-stock floor.'),35,91],
  ['sea',pair('欧线海运订舱代理','Europe ocean booking agent'),pair('保留绕航舱位并控制甩柜。','Secure diversion capacity and limit rolled bookings.'),60,74],
  ['air',pair('中东空域全货机调度官','Middle East freighter dispatcher'),pair('评估绕飞时效并协调备降。','Assess detour schedules and coordinate alternates.'),56,80],
  ['customs',pair('欧洲阿姆斯特丹仓清关官','Amsterdam customs lead'),pair('加速保税转运和优先清关。','Expedite bonded transfers and priority clearance.'),38,67],
  ['finance',pair('供应链财务风控官','Supply-chain finance risk lead'),pair('管控附加费与资金占用。','Contain surcharges and working-capital exposure.'),29,86],
].map(([id, role, mandate, riskAppetite, priority]) => ({id,role,mandate,riskAppetite,priority,enabled:true} as AgentPersona))

const roundTitles = [pair('首轮冲击','Initial shock'),pair('级联传导','Cascading impact'),pair('终局演化','Network outcome')]
const narratives = [
  [pair('优先重排承诺订单，保留可用舱位。','Re-sequence urgent orders and retain available capacity.'),pair('提前激活海陆接驳与全货机运力。','Activate sea–land relays and freighter capacity early.'),pair('等待确认积压，准备冻结非必要补货。','Monitor backlogs and prepare to freeze discretionary replenishment.')],
  [pair('延迟逐步传导至海外仓，启动在途优先级。','Delays reach overseas warehouses. In-transit priority is activated.'),pair('替代枢纽分担积压，高优先级货物先行。','Alternate hubs absorb backlogs and clear priority freight first.'),pair('缺口扩至次级仓，临时加收附加费。','Shortfalls spread to secondary sites and surcharges rise.')],
  [pair('舱位逐步释放，补货节奏部分恢复。','Capacity gradually returns and replenishment partially recovers.'),pair('跨模式接驳稳定供货，保留常备冗余。','Multimodal relays stabilize supply and retain spare capacity.'),pair('跨区域库存跌破警戒，启动应急分配。','Regional inventory falls below thresholds and emergency allocation starts.')],
]
const partyActions = [
  pair('保护重点 SKU','Protect critical SKUs'),pair('释放应急仓容','Release contingency storage'),pair('锁定替代舱位','Reserve alternate capacity'),
  pair('协调备选班次','Coordinate alternate flights'),pair('优先安排清关','Prioritize customs clearance'),pair('重新核定附加费','Reprice surcharges'),
]
const roundTo = (value: number, places = 1) => Number(value.toFixed(places))
export function computeSimulation(selectedEventIds: string[], personas: AgentPersona[], activeEvents: RiskEvent[] = events): SimulationRound[] {
  const chosen = activeEvents.filter(event => selectedEventIds.includes(event.id))
  const active = personas.filter(persona => persona.enabled)
  const weight = active.reduce((sum,p) => sum + p.priority,0)
  const appetite = weight ? active.reduce((sum,p) => sum + p.riskAppetite*p.priority,0)/weight : 18
  const readiness = weight/(personas.length*100 || 1)
  const pressure = chosen.reduce((sum,event) => sum+event.score,0)/6
  return roundTitles.map((title, index) => {
    const pivot = Math.round(Math.min(43, Math.max(0, 8+appetite*0.34+readiness*6+index-(chosen.length ? 2 : 8))))
    const tail = chosen.length ? Math.round(4+pressure*0.24+(1-readiness)*10+index-(appetite-40)*0.05) : 0
    const probabilities = [100-pivot-tail,pivot,tail]
    return { title, round:index+1, window:['T+48h','T+7d','T+14d'][index], branches: probabilities.map((probability,track) => {
      const delay = roundTo(Math.max(0,pressure*(0.10+index*0.04)*[1,0.57,1.65][track]*(1.2-readiness*0.22)))
      const dos = Object.fromEntries(warehouses.map(warehouse => {
        const related = chosen.filter(event => event.lanes.some(lane => sites[laneById[lane.id].destination] === warehouse.anchor)).length
        return [warehouse.id, roundTo(Math.max(0, warehouse.dos! - delay*warehouse.exposure/100*(related ? 0.7+related*0.12 : 0)))]
      }))
      return {id:`r${index+1}-b${track}`,track,probability,delay,dos,cost:Math.round(delay*(9000+pressure*90)*[1,1.33,1.7][track]),
        summary:chosen.length ? narratives[index][track] : pair('无事件输入，库存与时效维持基线。','No event inputs. Inventory and lead time remain at baseline.'),
        payoffs:active.map(persona => ({personaId:persona.id,action:partyActions[initialPersonas.findIndex(p=>p.id===persona.id)],payoff:Math.round((persona.priority/100)*(track===1 ? 14+persona.riskAppetite*0.19 : 9)-delay*(1.1+(100-persona.riskAppetite)/100))}))}
    })}
  })
}

export const strategies: NodeStrategy[] = [
  {id:'salalah',anchor:'port:OMSLL',title:pair('塞拉莱外溢前置仓','Salalah overflow hub'),description:pair('在阿曼建立前置仓，绕过霍尔木兹海峡补给海湾市场。','Pre-position inventory in Oman to serve Gulf markets outside the Hormuz crossing.'),coverage:{'city:AEDXB':5,'city:SARUH':6},resilience:10,delay:2.2,quarterlyCost:137000,investment:210000},
  {id:'fujairah',anchor:'port:AEFJR',title:pair('富查伊拉东岸接驳仓','Fujairah east-coast relay'),description:pair('以 24 小时公路接驳补给迪拜与沙特区域仓。','Relay freight by road to Dubai within 24 hours and onward to Saudi stock points.'),coverage:{'city:AEDXB':7,'city:SARUH':3},resilience:9,delay:1.9,quarterlyCost:126000,investment:173000},
  {id:'benelux',anchor:'port:NLRTM',title:pair('鹿特丹 / 阿姆斯特丹缓冲库存','Rotterdam / Amsterdam buffer'),description:pair('增加 14 DOS 保税库存，支持欧洲仓跨区调拨。','Add 14 days of bonded inventory and enable transfers to European warehouses.'),coverage:{'city:NLAMS':14,'city:GBLON':4,'city:PLWAW':5},resilience:9,delay:1.2,quarterlyCost:184000,investment:250000},
  {id:'mersin',anchor:'port:TRMER',title:pair('梅尔辛地中海中转枢纽','Mersin Mediterranean hub'),description:pair('串联海运、铁路与公路，分流东地中海货量。','Connect sea, rail and road to redistribute Eastern Mediterranean volumes.'),coverage:{'city:TRIST':8,'city:NLAMS':2,'city:PLWAW':3},resilience:7,delay:1.5,quarterlyCost:96000,investment:120000},
]
export function computeResilience(strategyIds: string[], dos: Record<string,number>, disruptionDelay: number) {
  const active = strategies.filter(strategy=>strategyIds.includes(strategy.id))
  const sum = (key: 'resilience'|'delay'|'quarterlyCost'|'investment') => active.reduce((total,strategy)=>total+strategy[key],0)
  const before = Object.fromEntries(warehouses.map(w=>[w.id,dos[w.id] ?? w.dos!]))
  const after = Object.fromEntries(warehouses.map(w=>[w.id,roundTo(before[w.id]+active.reduce((total,strategy)=>total+(strategy.coverage[w.id] ?? 0),0))]))
  const risk = (values: Record<string,number>) => warehouses.reduce((total,w)=>total+Math.max(0,w.safetyStock!+3-values[w.id])*w.dailyOutbound!,0)
  const remaining = risk(after)
  const original = risk(before)
  const score = Math.max(40,Math.round(79-disruptionDelay*3.2))
  const delay = roundTo(Math.min(disruptionDelay,sum('delay')))
  const cost = sum('quarterlyCost')
  const net = (original-remaining)*20+delay*108000-cost
  const sla = Math.max(65,roundTo(99-disruptionDelay*1.35))
  return {before,after,score,afterScore:Math.min(99,score+sum('resilience')),delay,stockout:original?Math.round((remaining-original)/original*100):0,
    sla,afterSla:Math.min(99.5,roundTo(sla+delay*1.23)),roi:cost?Math.round(net/cost*100):0,payback:net>0?roundTo(sum('investment')/net*3):null, quarterlyNet:Math.round(net)}
}
