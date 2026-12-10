import bundle from './generated/referenceBundle.json'
import { buildRecentNewsEvents, snapshotNewsSources, buildWatchlistFromEvents } from './recentNewsSnapshot'
import { deriveSelectedImpacts, deriveSignals } from '../services/riskIntelligenceService'
import { bundledLanes } from '../services/laneCatalogStorage'
import { pair } from '../i18n'
import type { Anchor, Channel, Exposure, LaneImpact, NewsSource, NodeStrategy, ReferenceLane, RiskEvent, WarehouseBaseline, WatchlistKeyword } from '../types'

export const anchors: Record<string, Anchor> = bundle.anchors
export const lanes = bundledLanes
export const sites = Object.fromEntries(bundle.sites.map(site => [site.id, site.anchor]))
export const reference = bundle.meta
export const avoidanceIds = ['chokepoint:strait-of-hormuz', 'chokepoint:bab-el-mandeb', 'chokepoint:suez-canal', 'airspace:middle-east']
export const [hormuz, mandeb, suez, fir] = avoidanceIds
export const channels: Channel[] = ['maritime', 'policy', 'weather', 'market']
export const exposureRank: Record<Exposure, number> = {must: 4, main: 3, shared: 2, alt_only: 1}
export const stampLabel = (stamp: string) => stamp.slice(5, 16).replace('T', ' ') + ' UTC'
export const severity = (score: number) => score >= 85 ? 'critical' : score >= 75 ? 'high' : 'guarded'

export const events: RiskEvent[] = buildRecentNewsEvents(lanes)
export const signals = deriveSignals(events)
export const newsSources: NewsSource[] = snapshotNewsSources
export const initialWatchlist: WatchlistKeyword[] = buildWatchlistFromEvents(events)

export const topLanes = ['CNSNZ-AEDXB','CNSNZ-SARUH','CNSNZ-EGCAI','CNSNZ-ZAJNB','CNSNZ-ETADD','CNGGZ-TRIST']
export const endpointAnchor = (id: string) => sites[id] ?? id
export const laneLabel = (id: string, lang: 'zh' | 'en', catalog: ReferenceLane[] = lanes) => {
  const lane = catalog.find(lane => lane.id === id)
  return lane ? [lane.origin, lane.destination].map(endpoint => {
    const anchor = endpointAnchor(endpoint)
    return anchors[anchor]?.name[lang] ?? anchor
  }).join(' → ') : id
}
export const selectedImpacts = (ids: string[], activeEvents: RiskEvent[] = events) => deriveSelectedImpacts(activeEvents, ids)
export const uniqueLanes = (items: LaneImpact[]) => [...new Set(items.map(item => item.id))]
const warehouseData = [
  ['city:AEDXB', 12, 9, 1240, 91], ['city:SARUH', 15, 10, 880, 84],
  ['city:EGCAI', 16, 10, 740, 79], ['city:ZAJNB', 18, 11, 680, 76],
  ['city:ETADD', 14, 9, 520, 72], ['city:TRIST', 17, 10, 820, 68],
] as const
export const warehouses: WarehouseBaseline[] = warehouseData.map(([anchor,dos,safetyStock,dailyOutbound,exposure]) => ({id:anchor,anchor,dos,safetyStock,dailyOutbound,exposure}))
const roundTo = (value: number, places = 1) => Number(value.toFixed(places))

export const strategies: NodeStrategy[] = [
  {id:'salalah',anchor:'port:OMSLL',title:pair('塞拉莱外溢前置仓','Salalah overflow hub'),description:pair('在阿曼建立前置仓，绕过霍尔木兹海峡补给海湾与红海市场。','Pre-position inventory in Oman to serve Gulf and Red Sea markets outside the Hormuz crossing.'),coverage:{'city:AEDXB':5,'city:SARUH':6,'city:ETADD':3},resilience:10,delay:2.2,quarterlyCost:137000,investment:210000},
  {id:'fujairah',anchor:'port:AEFJR',title:pair('富查伊拉东岸接驳仓','Fujairah east-coast relay'),description:pair('以 24 小时公路接驳补给迪拜与沙特区域仓。','Relay freight by road to Dubai within 24 hours and onward to Saudi stock points.'),coverage:{'city:AEDXB':7,'city:SARUH':3},resilience:9,delay:1.9,quarterlyCost:126000,investment:173000},
  {id:'jeddah',anchor:'port:SAJED',title:pair('吉达红海保税缓冲仓','Jeddah Red Sea buffer'),description:pair('扩充红海侧保税缓冲库存，协同覆盖沙特、埃及与东非补货。','Expand Red Sea bonded buffer stock to cover Saudi Arabia, Egypt, and East Africa replenishment.'),coverage:{'city:SARUH':6,'city:EGCAI':8,'city:ETADD':5},resilience:9,delay:1.6,quarterlyCost:148000,investment:195000},
  {id:'durban-buffer',anchor:'port:ZADUR',title:pair('德班 / 约堡南部非洲前置仓','Durban / Johannesburg forward buffer'),description:pair('在南部非洲提前储备安全库存，缓冲德班等泊与好望角海况波动。','Pre-position safety stock in Southern Africa to absorb Durban berth waits and Cape weather delays.'),coverage:{'city:ZAJNB':10,'city:ETADD':3},resilience:8,delay:1.8,quarterlyCost:118000,investment:160000},
]
export function computeResilience(strategyIds: string[], dos: Record<string,number>, disruptionDelay: number) {
  const active = strategies.filter(strategy=>strategyIds.includes(strategy.id))
  const sum = (key: 'resilience'|'delay'|'quarterlyCost'|'investment') => active.reduce((total,strategy)=>total+strategy[key],0)
  const before = Object.fromEntries(warehouses.map(w=>[w.id,dos[w.id] ?? w.dos]))
  const after = Object.fromEntries(warehouses.map(w=>[w.id,roundTo(before[w.id]+active.reduce((total,strategy)=>total+(strategy.coverage[w.id] ?? 0),0))]))
  const risk = (values: Record<string,number>) => warehouses.reduce((total,w)=>total+Math.max(0,w.safetyStock+3-values[w.id])*w.dailyOutbound,0)
  const remaining = risk(after)
  const original = risk(before)
  const score = Math.max(40,Math.round(79-disruptionDelay*3.2))
  const delay = roundTo(Math.min(disruptionDelay,sum('delay')))
  const cost = sum('quarterlyCost')
  const net = (original-remaining)*20+delay*108000-cost
  const sla = Math.max(65,roundTo(99-disruptionDelay*1.35))
  return {before,after,score,afterScore:Math.min(99,score+sum('resilience')),delay,stockout:original?Math.max(-85,Math.round((remaining-original)/original*100)):0,
    sla,afterSla:Math.min(99.5,roundTo(sla+delay*1.23)),roi:cost?Math.round(net/cost*100):0,payback:net>0?roundTo(sum('investment')/net*3):null, quarterlyNet:Math.round(net)}
}
