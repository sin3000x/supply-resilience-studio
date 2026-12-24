import bundle from '../generated/referenceBundle.json'
import scenario from '../../data/demo/scenario.json'
import { buildRecentNewsEvents, snapshotNewsSources, buildWatchlistFromEvents } from './newsSnapshotService'
import { deriveSelectedImpacts, deriveSignals } from './riskIntelligenceService'
import { bundledLanes } from './laneCatalogStorage'
import type {
  Anchor,
  Channel,
  Exposure,
  LaneImpact,
  NewsSource,
  NodeStrategy,
  ReferenceLane,
  RiskEvent,
  WarehouseBaseline,
  WatchlistKeyword,
} from '../types'

export const anchors: Record<string, Anchor> = bundle.anchors
export const lanes = bundledLanes
export const sites = Object.fromEntries(bundle.sites.map(site => [site.id, site.anchor]))
const countrySiteNamesById = new Map<string, { zh: string; en: string }>()
const countrySiteNamesByAnchor = new Map<string, { zh: string; en: string }>()
for (const site of bundle.sites as Array<{ id: string; anchor: string; name?: { zh: string; en: string }; granularity?: string }>) {
  if (site.granularity === 'country' && site.name) {
    countrySiteNamesById.set(site.id, site.name)
    countrySiteNamesByAnchor.set(site.anchor, site.name)
  }
}
export const countryDestinationName = (anchorId: string, lang: 'zh' | 'en'): string | undefined =>
  countrySiteNamesByAnchor.get(anchorId)?.[lang] ?? countrySiteNamesById.get(anchorId)?.[lang]
export const reference = bundle.meta
export const avoidanceIds: string[] = scenario.avoidanceIds
export const [hormuz, mandeb, suez, fir] = avoidanceIds
export const channels: Channel[] = ['maritime', 'policy', 'weather', 'market']
export const exposureRank: Record<Exposure, number> = { must: 4, main: 3, shared: 2, alt_only: 1 }
export const stampLabel = (stamp: string) => stamp.slice(5, 16).replace('T', ' ') + ' UTC'
export const severity = (score: number) => (score >= 85 ? 'critical' : score >= 75 ? 'high' : 'guarded')

export const events: RiskEvent[] = buildRecentNewsEvents(lanes)
export const signals = deriveSignals(events)
export const newsSources: NewsSource[] = snapshotNewsSources
export const initialWatchlist: WatchlistKeyword[] = buildWatchlistFromEvents(events)

export const topLanes: string[] = scenario.topLanes
export const endpointAnchor = (id: string) => sites[id] ?? id
export const endpointDisplayName = (id: string, lang: 'zh' | 'en'): string => {
  const countryName = countrySiteNamesById.get(id)?.[lang] ?? countrySiteNamesByAnchor.get(id)?.[lang]
  if (countryName) return countryName
  const anchor = endpointAnchor(id)
  return countrySiteNamesByAnchor.get(anchor)?.[lang] ?? anchors[anchor]?.name[lang] ?? anchor
}
export const laneLabel = (id: string, lang: 'zh' | 'en', catalog: ReferenceLane[] = lanes) => {
  const lane = catalog.find(item => item.id === id)
  return lane
    ? [lane.origin, lane.destination]
        .map(endpoint => endpointDisplayName(endpoint, lang))
        .join(' → ')
    : id
}
export const selectedImpacts = (ids: string[], activeEvents: RiskEvent[] = events) =>
  deriveSelectedImpacts(activeEvents, ids)
export const uniqueLanes = (items: LaneImpact[]) => [...new Set(items.map(item => item.id))]
export const warehouses: WarehouseBaseline[] = scenario.warehouses as unknown as WarehouseBaseline[]
export const strategies: NodeStrategy[] = scenario.strategies as unknown as NodeStrategy[]

const roundTo = (value: number, places = 1) => Number(value.toFixed(places))

export function computeResilience(strategyIds: string[], dos: Record<string, number>, disruptionDelay: number) {
  const active = strategies.filter(strategy => strategyIds.includes(strategy.id))
  const sum = (key: 'resilience' | 'delay' | 'quarterlyCost' | 'investment') =>
    active.reduce((total, strategy) => total + strategy[key], 0)
  const before = Object.fromEntries(warehouses.map(w => [w.id, dos[w.id] ?? w.dos]))
  const after = Object.fromEntries(
    warehouses.map(w => [
      w.id,
      roundTo(before[w.id] + active.reduce((total, strategy) => total + (strategy.coverage[w.id] ?? 0), 0)),
    ]),
  )
  const risk = (values: Record<string, number>) =>
    warehouses.reduce((total, w) => total + Math.max(0, w.safetyStock + 3 - values[w.id]) * w.dailyOutbound, 0)
  const remaining = risk(after)
  const original = risk(before)
  const score = Math.max(40, Math.round(79 - disruptionDelay * 3.2))
  const delay = roundTo(Math.min(disruptionDelay, sum('delay')))
  const cost = sum('quarterlyCost')
  const net = (original - remaining) * 20 + delay * 108000 - cost
  const sla = Math.max(65, roundTo(99 - disruptionDelay * 1.35))
  return {
    before,
    after,
    score,
    afterScore: Math.min(99, score + sum('resilience')),
    delay,
    stockout: original ? Math.max(-85, Math.round(((remaining - original) / original) * 100)) : 0,
    sla,
    afterSla: Math.min(99.5, roundTo(sla + delay * 1.23)),
    roi: cost ? Math.round((net / cost) * 100) : 0,
    payback: net > 0 ? roundTo((sum('investment') / net) * 3) : null,
    quarterlyNet: Math.round(net),
  }
}
