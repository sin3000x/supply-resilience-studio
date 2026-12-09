import bundle from '../data/generated/referenceBundle.json'
import { buildWatchlistFromEvents, buildRecentNewsEvents, snapshotNewsSources, snapshotWindow } from '../data/recentNewsSnapshot'
import type { Anchor, Exposure, LaneImpact, Localized, ReferenceLane, RiskEvent, RiskFeedSnapshot, RiskFeedWindow } from '../types'

const anchors: Record<string, Anchor> = bundle.anchors
const exposureRank: Record<Exposure, number> = { must: 4, main: 3, shared: 2, alt_only: 1 }

const regionMap = new Map<string, Localized>(
  bundle.regions.map(region => [region.id, region.name as Localized])
)

export interface RiskIntelligenceProvider {
  getSnapshot(lanes: ReferenceLane[]): RiskFeedSnapshot
  fetchFeed(lanes: ReferenceLane[]): Promise<RiskFeedSnapshot>
}

export const snapshotRiskIntelligenceProvider: RiskIntelligenceProvider = {
  getSnapshot(lanes: ReferenceLane[]): RiskFeedSnapshot {
    const events = buildRecentNewsEvents(lanes)
    return {
      events,
      sources: snapshotNewsSources,
      watchlist: buildWatchlistFromEvents(events),
      window: snapshotWindow,
      sourceMode: 'snapshot',
    }
  },
  async fetchFeed(lanes: ReferenceLane[]): Promise<RiskFeedSnapshot> {
    // Placeholder for future live backend API integration (e.g., fetch('/api/risk-intelligence/feed')).
    return this.getSnapshot(lanes)
  },
}

export const riskIntelligenceService: RiskIntelligenceProvider = snapshotRiskIntelligenceProvider

export function deriveSignals(events: RiskEvent[]) {
  return events
    .flatMap(event => event.evidence.map(evidence => ({ ...evidence, eventId: event.id, score: event.score })))
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function deriveSelectedImpacts(events: RiskEvent[], selectedEventIds: string[]): LaneImpact[] {
  const unique = new Map<string, LaneImpact>()
  events
    .filter(event => selectedEventIds.includes(event.id))
    .flatMap(event => event.lanes)
    .forEach(impact => {
      const key = `${impact.id}:${impact.mode}`
      const existing = unique.get(key)
      if (!existing || exposureRank[existing.exposure] < exposureRank[impact.exposure]) {
        unique.set(key, impact)
      }
    })
  return [...unique.values()].sort((a, b) => Number(b.verified) - Number(a.verified) || exposureRank[b.exposure] - exposureRank[a.exposure])
}

export function deriveAvoidanceAnchors(events: RiskEvent[], selectedEventIds: string[]): string[] {
  return [...new Set(events.filter(event => selectedEventIds.includes(event.id)).flatMap(event => event.avoidance))]
}

export function eventDateKey(iso: string): string {
  return iso.slice(0, 10)
}

export function deriveTimelineDates(window: RiskFeedWindow): string[] {
  const start = new Date(`${window.start}T00:00:00Z`)
  const end = new Date(`${window.end}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [window.end || window.start].filter(Boolean)
  }
  const dates: string[] = []
  const cursor = new Date(start)
  while (cursor <= end && dates.length < 31) {
    dates.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return dates
}

export function formatWindowLabel(window: RiskFeedWindow): string {
  const start = window.start.replace(/-/g, '.')
  const end = window.end.slice(5).replace(/-/g, '.')
  return `${start} — ${end}`
}

export interface RegionRankingEntry {
  id: string
  name: Localized
  score: number
  laneCount: number
}

export function deriveRegionRankings(events: RiskEvent[], visibleEventIds: string[]): RegionRankingEntry[] {
  const visibleSet = new Set(visibleEventIds)
  const grouped = new Map<string, { name: Localized; events: RiskEvent[] }>()

  for (const event of events) {
    const regionId = event.region ?? anchors[event.anchors[0]]?.region ?? 'global'
    const regionName = regionMap.get(regionId) ?? { zh: regionId, en: regionId }
    const bucket = grouped.get(regionId) ?? { name: regionName, events: [] }
    if (visibleSet.has(event.id)) {
      bucket.events.push(event)
    }
    grouped.set(regionId, bucket)
  }

  return [...grouped.entries()]
    .map(([id, { name, events: related }]) => {
      const score = Math.max(0, ...related.map(event => event.score))
      const laneCount = new Set(related.flatMap(event => event.lanes.map(lane => lane.id))).size
      return { id, name, score, laneCount }
    })
    .sort((a, b) => b.score - a.score || b.laneCount - a.laneCount)
}
