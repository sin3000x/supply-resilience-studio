import type { Exposure, LaneImpact, RiskEvent } from '../types'

export const exposureRank: Record<Exposure, number> = { must: 4, main: 3, shared: 2, alt_only: 1 }
export const uniqueLanes = (items: LaneImpact[]) => [...new Set(items.map((item) => item.id))]

export function deriveRiskSelection(events: RiskEvent[], selectedEventIds: string[]) {
  const ids = new Set(selectedEventIds)
  const selectedEvents = events.filter((event) => ids.has(event.id))
  const unique = new Map<string, LaneImpact>()
  for (const event of selectedEvents) {
    for (const impact of event.lanes) {
      const key = `${impact.id}:${impact.mode}`
      const existing = unique.get(key)
      if (!existing || exposureRank[existing.exposure] < exposureRank[impact.exposure]) {
        unique.set(key, impact)
      }
    }
  }
  const impacts = [...unique.values()].sort((a, b) => exposureRank[b.exposure] - exposureRank[a.exposure])
  const avoidance = [...new Set(selectedEvents.flatMap((event) => event.avoidance))]
  return { selectedEvents, impacts, laneIds: uniqueLanes(impacts), avoidance }
}
