import { scoreItinerary } from '../generated/router/via-router.mjs'
import { anchors } from './scenarioCatalog'
import type { GraphNode, MapLeg, Route, RouteParamOverrides } from '../map/types'

function haversineKm(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad
  const dLon = (b[0] - a[0]) * rad
  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const h = sinLat * sinLat + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * sinLon * sinLon
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function resolveCountry(id: string, nodesById: ReadonlyMap<string, GraphNode>): string | undefined {
  const direct = nodesById.get(id)?.country
  if (direct && /^[A-Z]{2}$/.test(direct)) return direct
  const anchor = Object.hasOwn(anchors, id) ? anchors[id] : undefined
  const unlocode = typeof anchor?.codes?.unlocode === 'string' ? anchor.codes.unlocode : undefined
  if (unlocode && unlocode.length >= 2 && /^[A-Z]{2}/.test(unlocode)) return unlocode.slice(0, 2)
  const match = /^(?:city|port|terminal|rail-terminal|border|country):([A-Z]{2})/.exec(id)
  if (match) return match[1]
  if (/^[A-Z]{2}[A-Z0-9]{3}$/.test(id)) return id.slice(0, 2)
  return undefined
}

export function legDistance(leg: MapLeg): number {
  if (Number.isFinite(leg.distanceKm) && (leg.distanceKm ?? 0) >= 0) return +(leg.distanceKm as number).toFixed(1)
  if (!leg.geometry || leg.geometry.length < 2) return 0
  let total = 0
  for (let i = 1; i < leg.geometry.length; i++) {
    total += haversineKm(leg.geometry[i - 1], leg.geometry[i])
  }
  return +total.toFixed(1)
}

export function scoreBusinessLegs(
  legs: MapLeg[],
  overrides?: RouteParamOverrides,
  nodesById: ReadonlyMap<string, GraphNode> = new Map(),
): Route['metrics'] {
  return scoreItinerary(
    legs.map(leg => ({ ...leg, distanceKm: legDistance(leg) })),
    (id: string) => resolveCountry(id, nodesById),
    overrides,
  )
}
