import { endpointAnchor, laneLabel, lanes as bundledLanes, sites } from './scenarioCatalog'
import { pair } from '../i18n'
import { routeModeTitle, transportChain } from '../map/mode-labels'
import { routeSignature } from '../map/compare-model'
import { routeRoleLabel } from './laneRoutes'
import { routingModes, type CompareRoute, type RouteParamOverrides, type RouteQuery, type RouteMode } from '../map/types'
import type { AdoptedRoute, AppState, Language, ReferenceLane } from '../types'

// A lane handoff replaces any custom endpoints and stops from the previous trial.
export function laneSelection(modes: RouteMode[]): AppState['routeSelection'] {
  const requested = new Set(modes.flatMap(mode => mode.split('-')))
  if (requested.has('land')) {
    requested.add('rail')
    requested.add('road')
  }
  return { modes: routingModes.filter(mode => requested.has(mode)), via: [] }
}

type Selection = AppState['routeSelection']

export function updateRouteSelection(current: Selection, changes: Partial<Selection>): Selection {
  const next = { ...current, ...changes }
  if (next.segmentModes && (next.segmentModes.length !== next.via.length + 1 ||
      next.segmentModes.some(mode => !next.modes.includes(mode)))) {
    delete next.segmentModes
  }
  return next
}

export function currentRouteQuery(state: AppState, laneId = state.laneId): RouteQuery {
  const lane = state.lanes.find(item=>item.id===laneId)
  const [origin='',destination=''] = laneId.split('-')
  const queryEndpoint = (id: string) => sites[id]?.split(':').at(-1) ?? id
  const from = lane ? queryEndpoint(lane.origin) : origin
  const to = lane ? queryEndpoint(lane.destination) : destination
  return {
    from:laneId === state.laneId ? state.routeSelection.from ?? from : from,
    to:laneId === state.laneId ? state.routeSelection.to ?? to : to,
    via:laneId === state.laneId ? state.routeSelection.via : [],
    segmentModes: laneId === state.laneId ? state.routeSelection.segmentModes : undefined,
    modes:state.routeSelection.modes,
    avoid:state.avoidedAnchors,
  }
}
export function planKey(query:Pick<RouteQuery,'from'|'to'>, lanes:ReferenceLane[] = bundledLanes) {
  const matches = (endpoint:string, value:string) => endpointAnchor(endpoint) === value || endpointAnchor(endpoint).split(':').at(-1) === value
  return lanes.find(lane=>matches(lane.origin,query.from)&&matches(lane.destination,query.to))?.id ?? `${query.from} → ${query.to}`
}
export const planLabel = (query:RouteQuery, language:Language, lanes:ReferenceLane[] = bundledLanes) => laneLabel(planKey(query,lanes),language,lanes)
export const decisionSignature = (route: CompareRoute) => routeSignature(route)

export function sameParams(saved: AdoptedRoute, current: RouteParamOverrides) {
  return Object.keys(saved.overrides).length === Object.keys(current).length &&
    Object.entries(saved.overrides).every(([key, value]) => current[key] === value)
}

export function isCurrentAdoption(saved: AdoptedRoute | undefined, option: CompareRoute, current: RouteParamOverrides) {
  return !!saved && sameParams(saved, current) && decisionSignature(saved.option) === decisionSignature(option)
}

export function routeNodeLabel(route: CompareRoute, id: string, language: Language) {
  const node = route.waypoints.find(point => point.id === id) ?? route.chokepoints.find(point => point.id === id)
  return node ? (language === 'zh' ? node.name_zh || node.name_en : node.name_en || node.name_zh) || id : id
}

export function routeTitle(route: CompareRoute) {
  const { stops } = transportChain(route)
  let ids = route.viaHub ? [route.viaHub.id] : stops.slice(1, -1)
  if (!ids.length) ids = [route.originGateway?.id, route.destGateway?.id].filter((id): id is string => !!id)
  if (!ids.length && route.businessMeta) ids = route.nodeSequence.filter((_, i, list) => !i || i === list.length - 1)
  const title = (lang: Language) => [
    route.businessMeta && routeRoleLabel(route.businessMeta.role, lang),
    routeModeTitle(route, lang),
    ids.map(id => routeNodeLabel(route, id, lang)).join(' → '),
  ].filter(Boolean).join(' · ')
  return pair(title('zh'), title('en'))
}

export function matchesRouteQuery(route: CompareRoute, query: RouteQuery) {
  if (route.businessMeta) return route.businessMeta.availability === 'available'
  return route.compareGroup === 'disrupted' && (!query.via.length || route.compareRole === 'via')
}
