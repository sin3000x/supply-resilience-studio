import type { Coordinates, Mode } from '../types'

export type RouteMode = Mode | 'local'
export type RoutingMode = 'sea' | 'air' | 'sea-air' | 'rail' | 'road'
export const routingModes: RoutingMode[] = ['sea', 'air', 'sea-air', 'rail', 'road']
export type CompareRole = 'baseline-affected' | 'baseline' | 'detour' | 'land-sub' | 'via' | 'unchanged'
export type CompareLayer = 'both' | 'detour' | 'baseline'

export interface NamedNode {
  id: string
  refId?: string
  code?: string
  name_zh?: string
  name_en?: string
}
export interface GraphNode extends NamedNode {
  type: string
  lon: number
  lat: number
  refIds?: string[]
  legacyIds?: string[]
  functions?: string[]
  aliases?: string[]
  country?: string
  region?: string
  featured?: boolean
  gatewayType?: 'water' | 'air' | 'land'
  portTier?: number
  airportSize?: string
  routeCount?: number
  landDegree?: number
  affectedLaneCount?: number
  snapDistanceKm?: number
  roadSnapKm?: number
  marnetVertexId?: number
  roadVertexId?: number
  hasMarnet?: boolean
  hasRoadnet?: boolean
  isHub?: boolean
}
export interface AirspaceGeometry extends NamedNode {
  lon: number
  lat: number
  polygons?: Coordinates[][]
  boxes?: { minLon: number; maxLon: number; minLat: number; maxLat: number }[]
  oceanic?: boolean
}
export interface GraphLink {
  mode: RouteMode
  coords: Coordinates[]
  from?: string
  to?: string
  corridor?: string
  distanceKm?: number
  frequency?: number
  vertexFrom?: number
  vertexTo?: number
  passage?: string
}
export type AirEdge = [from: string, to: string, frequency: number, freighter: number]
export interface GraphLayers {
  sea: GraphLink[]
  air: AirEdge[]
  land: GraphLink[]
  road: GraphLink[]
  airspace: AirspaceGeometry[]
  fir: AirspaceGeometry[]
}
export type GraphLayer = keyof GraphLayers

export interface Leg {
  kind: string
  mode: RouteMode
  from: string
  to: string
  fromName?: string
  toName?: string
  corridor?: string
  distanceKm: number
  geometry?: Coordinates[]
  passages?: string[]
  detouredAround?: string[]
  detourEstimated?: boolean
}
export interface Waypoint extends GraphNode { role?: string }
export interface Route {
  routeId: string
  mode: RouteMode
  modeLabel?: string
  metrics: { distanceKm: number; transitDays: number; costIndex: number; transferCount?: number }
  nodeSequence: string[]
  legs: Leg[]
  waypoints: Waypoint[]
  chokepoints: NamedNode[]
  originGateway?: NamedNode
  destGateway?: NamedNode
  viaHub?: NamedNode
  detouredAround?: string[]
  deltaDays?: number | null
  costMultiplier?: number | null
  modeled?: boolean
}
export interface CompareRoute extends Route {
  compareRole: CompareRole
  compareGroup: 'baseline' | 'disrupted'
  rawRouteId: string
  signature: string
  isAffected?: boolean
  deltaKm?: number | null
  showDelta?: boolean
  pairedRouteId?: string | null
  baselineRef?: CompareRoute | null
}
export interface CompareData {
  avoid: string[]
  baseline: Route[]
  affected: Route[]
  alternatives: Route[]
  landSubstitutions: Route[]
  via?: string[]
  viaRoutes?: Route[]
  impactSummary?: { seaCutOff?: boolean; seaDetoured?: boolean }
  source?: 'router' | 'reference' | 'estimated'
}
export interface RouteQuery {
  from: string
  to: string
  modes: RoutingMode[]
  via: string[]
  avoid: string[]
}
export interface WorldGeometry {
  features: { geometry: { type: 'Polygon'; coordinates: Coordinates[][] } | { type: 'MultiPolygon'; coordinates: Coordinates[][][] } | null }[]
}
