import type { Coordinates, Mode, RouteRole } from '../types'

export type RouteMode = Mode | `${string}-${string}`
export type RoutingMode = 'sea' | 'air' | 'rail' | 'road'
export const routingModes: RoutingMode[] = ['sea', 'air', 'rail', 'road']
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
  mode: Mode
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
  mode: Mode
  from: string
  to: string
  fromName?: string
  toName?: string
  corridor?: string
  distanceKm: number
  geometry?: Coordinates[]
  passages?: string[]
  detouredAround?: string[]
  segmentIndex?: number
  borderTypes?: string[]
  isTechStop?: boolean
  isSeaAirTransfer?: boolean
  detourEstimated?: boolean
}
export type MapLeg = Omit<Leg, 'distanceKm'> & { distanceKm?: number; schematicArrow?: boolean }
export type RouteParamOverrides = Readonly<Record<string, number>>
export type RouteParam = {
  key: string
  group: string
  label: string
  unit: string
  default: number
  description: string
} & ({ adjustable: true; min: number; max: number } | { adjustable: false })

export interface RouteModelParams {
  modelVersion: string
  costUnit: string
  formulas: { id: string; label: string; days: string; cost: string }[]
  groups: {
    id: string
    section: 'cost'
    label: string
    description: string
    params: RouteParam[]
  }[]
}

export interface CalculationItem {
  label: string
  expr: string
  value: number
  params: string[]
}

export interface RouteBreakdown {
  legs: {
    from: string
    to: string
    mode: RouteMode
    kind: string
    distanceKm: number
    days: CalculationItem[]
    cost: CalculationItem[]
    subtotal: { distanceKm: number; transitDays: number; costIndex: number }
  }[]
  roundingDays?: number
}

export interface Waypoint extends GraphNode { role?: string }
export interface Route<M extends RouteMode = Mode> {
  routeId: string
  mode: M
  gatewayChain?: RouteMode
  gatewayPath?: string[]
  modeLabel?: string
  metrics: { distanceKm: number; transitDays: number; costIndex: number; transferCount?: number; breakdown?: RouteBreakdown }
  nodeSequence: string[]
  legs: Leg[]
  waypoints: Waypoint[]
  chokepoints: NamedNode[]
  originGateway?: NamedNode
  destGateway?: NamedNode
  viaHub?: NamedNode
  detouredAround?: string[]
  detourEstimated?: boolean
  segments?: { mode: Mode }[]
  transfers?: { at: string; fromMode: Mode; toMode: Mode; dwellDays: number; costIndex: number }[]
  deltaDays?: number | null
  costMultiplier?: number | null
  modeled?: boolean
}
export interface BusinessRouteMeta {
  pathId: string
  laneId: string
  role: RouteRole
  availability: 'available' | 'blocked'
  blockedBy: { id: string; label: string }[]
  resourceReadiness: {
    filledCustoms: number
    totalGateways: number
    filledSegments: number
    totalSegments: number
    status: 'ready' | 'partial' | 'unconfigured'
  }
}

export interface CompareRoute extends Route<RouteMode> {
  compareRole: CompareRole
  compareGroup: 'baseline' | 'disrupted'
  rawRouteId: string
  signature: string
  isAffected?: boolean
  deltaKm?: number | null
  showDelta?: boolean
  pairedRouteId?: string | null
  baselineRef?: CompareRoute | null
  routeRole?: RouteRole
  catalogPathId?: string
  laneId?: string
  touchesAvoidance?: boolean
  label?: string
  businessMeta?: BusinessRouteMeta
}
export interface RoutesData {
  avoid: string[]
  routes: Route<RouteMode>[]
  via?: string[]
  countsByMode?: Record<string, number>
  graphVersion?: string
}
export interface CompareData {
  avoid: string[]
  baseline: Route[]
  affected: Route[]
  alternatives: Route[]
  landSubstitutions: Route[]
  via?: string[]
  viaRoutes?: Route<RouteMode>[]
  impactSummary?: { seaCutOff?: boolean; seaDetoured?: boolean }
  graphVersion?: string
}
export interface RouteQuery {
  from: string
  to: string
  modes: RoutingMode[]
  via: string[]
  segmentModes?: RoutingMode[]
  avoid: string[]
}
export interface WorldGeometry {
  features: { geometry: { type: 'Polygon'; coordinates: Coordinates[][] } | { type: 'MultiPolygon'; coordinates: Coordinates[][][] } | null }[]
}
