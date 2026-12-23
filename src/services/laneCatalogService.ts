import type { Exposure, LaneMode, Mode, ReferenceLane, ReferencePath, RouteRole } from '../types'

export const laneModes: Mode[] = ['sea', 'air', 'rail', 'road', 'sea-air', 'sea-land', 'local']
export const routeRoles: RouteRole[] = ['primary', 'alternate', 'secondary_alternate']

export function recomputeAnchorExposure(paths: ReferencePath[]): LaneMode['anchor_exposure'] {
  const primary = new Map<string, number>()
  const alternate = new Set<string>()
  let primaryCount = 0
  for (const path of paths) {
    const anchors = new Set(path.anchors)
    if (path.role === 'primary') {
      primaryCount++
      for (const id of anchors) primary.set(id, (primary.get(id) ?? 0) + 1)
    } else {
      for (const id of anchors) alternate.add(id)
    }
  }
  return Object.fromEntries([...new Set([...primary.keys(), ...alternate])].sort().map(id => {
    const count = primary.get(id) ?? 0
    const exposure: Exposure = !count ? 'alt_only' : count === primaryCount ? 'must'
      : alternate.has(id) || count > 1 ? 'shared' : 'main'
    return [id, exposure]
  }))
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[\w:.-]+$/.test(value)
}

export function validateLaneCatalog(value: unknown, references?: {
  anchors: ReadonlySet<string>; endpoints: ReadonlySet<string>
}): ReferenceLane[] {
  if (!Array.isArray(value)) throw new Error('catalog')
  const ids = new Set<string>()
  const pairs = new Set<string>()
  return value.map((lane: unknown) => {
    if (!object(lane) || !identifier(lane.id) || !identifier(lane.origin) || !identifier(lane.destination)
      || (lane.basis !== 'verified' && lane.basis !== 'reference') || !object(lane.modes)) throw new Error('lane')
    const od = `${lane.origin}>${lane.destination}`
    if (ids.has(lane.id) || pairs.has(od)) throw new Error('duplicate lane')
    if (references && (!references.endpoints.has(lane.origin) || !references.endpoints.has(lane.destination))) {
      throw new Error('endpoint')
    }
    ids.add(lane.id)
    pairs.add(od)
    const modes: ReferenceLane['modes'] = {}
    if (!Object.keys(lane.modes).length) throw new Error('missing mode')
    for (const [mode, data] of Object.entries(lane.modes)) {
      if (!laneModes.includes(mode as Mode) || !object(data) || typeof data.confidence !== 'string'
        || !data.confidence.trim() || !object(data.anchor_exposure) || !Array.isArray(data.paths)
        || !data.paths.length) throw new Error('mode')
      if (Object.values(data.anchor_exposure).some(exposure => !['must', 'main', 'shared', 'alt_only'].some(valid => valid === exposure))) {
        throw new Error('exposure')
      }
      const pathIds = new Set<string>()
      const paths = data.paths.map((path: unknown): ReferencePath => {
        if (!object(path) || !identifier(path.id) || pathIds.has(path.id)
          || !routeRoles.includes(path.role as RouteRole) || !Array.isArray(path.anchors)
          || !path.anchors.length || !path.anchors.every(id => identifier(id) && (!references || references.anchors.has(id)))) {
          throw new Error('path')
        }
        pathIds.add(path.id)
        return { id: path.id, role: path.role as RouteRole, anchors: path.anchors }
      })
      modes[mode as Mode] = { confidence: data.confidence, anchor_exposure: recomputeAnchorExposure(paths), paths }
    }
    return { id: lane.id, origin: lane.origin, destination: lane.destination, basis: lane.basis, modes }
  })
}
