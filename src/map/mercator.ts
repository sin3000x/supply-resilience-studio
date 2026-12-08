import type { Coordinates } from '../types'
import type { AirspaceGeometry } from './types'
import type { MercatorRing } from './map-geometry'

export const wrapUnit = (value: number) => ((value % 1) + 1) % 1
export const lonToMx = (lon: number) => wrapUnit((lon + 180) / 360)
export function latToMy(lat: number) {
  const sin = Math.sin(Math.max(-80, Math.min(83, lat)) * Math.PI / 180)
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)
}
export const toMercator = ([lon, lat]: Coordinates): Coordinates => [lonToMx(lon), latToMy(lat)]
export const nearestCopyMx = (mx: number, center: number) => mx + Math.round(center - mx)

export function unwrapMxs(coords: Coordinates[]) {
  const result: Coordinates[] = []
  for (const point of coords) {
    const [mx, my] = toMercator(point)
    result.push([result.length ? nearestCopyMx(mx, result[result.length - 1][0]) : mx, my])
  }
  return result
}

export function bounds(points: Coordinates[]): MercatorRing {
  let minMx = Infinity, minMy = Infinity, maxMx = -Infinity, maxMy = -Infinity
  for (const [x, y] of points) {
    minMx = Math.min(x, minMx)
    minMy = Math.min(y, minMy)
    maxMx = Math.max(x, maxMx)
    maxMy = Math.max(y, maxMy)
  }
  return { points, minMx, maxMx, minMy, maxMy }
}

const airspaceRings = new WeakMap<AirspaceGeometry, MercatorRing[]>()
export function spaceRings(space: AirspaceGeometry) {
  const cached = airspaceRings.get(space)
  if (cached) return cached
  const rings = space.polygons?.length ? space.polygons : space.boxes?.map(({ minLon, minLat, maxLon, maxLat }): Coordinates[] => [
    [minLon, minLat], [maxLon, minLat], [maxLon, maxLat], [minLon, maxLat], [minLon, minLat],
  ]) ?? []
  const prepared = rings.filter(ring => ring.length >= 3).map(ring => bounds(unwrapMxs(ring)))
  airspaceRings.set(space,prepared)
  return prepared
}

export function* visibleWorldOffsets(center: number, zoom: number, minMx: number, maxMx: number) {
  const halfWidth = 0.5 / zoom
  const first = Math.ceil(center - halfWidth - maxMx)
  const last = Math.floor(center + halfWidth - minMx)
  for (let offset = first; offset <= last; offset++) yield offset
}

export interface MapView { centerMx: number; centerMy: number; zoom: number }
export const defaultView: MapView = { centerMx: .5, centerMy: latToMy(20), zoom: 1 }

export function fitRoutesToView(coords: Coordinates[], width: number, height: number): MapView {
  if (!coords.length) return defaultView
  const points = coords.map(toMercator)
  const xs = points.map(([x]) => x).sort((a,b) => a - b)
  let start = xs[0], largestGap = 0
  for (let i = 0; i < xs.length; i++) {
    const next = xs[(i + 1) % xs.length] + (i === xs.length - 1 ? 1 : 0)
    if (next - xs[i] > largestGap) {
      largestGap = next - xs[i]
      start = wrapUnit(next)
    }
  }
  const { minMy, maxMy } = bounds(points)
  return {
    centerMx: wrapUnit(start + (1 - largestGap) / 2),
    centerMy: (minMy + maxMy) / 2,
    zoom: Math.min(80, 0.78 / Math.max(.001, 1 - largestGap), height * .74 / (width * Math.max(.001, maxMy - minMy))),
  }
}
