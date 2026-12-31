import { endpointAnchor, laneLabel, lanes as bundledLanes, sites } from './scenarioCatalog'
import { pair } from '../i18n'
import { routeModeTitle, transportChain } from '../map/mode-labels'
import { routeSignature } from '../map/compare-model'
import { routeRoleLabel } from './laneRoutes'
import { routingModes, type CompareRoute, type RouteQuery, type RouteMode } from '../map/types'
import type { AppState, Language, ReferenceLane } from '../types'

// A lane handoff replaces any custom endpoints and stops from the previous trial.
export function laneSelection(modes: RouteMode[]): AppState['routeSelection'] {
  const requested = new Set(modes.flatMap(mode => mode.split('-')))
  if (requested.has('land')) {
    requested.add('rail')
    requested.add('road')
  }
  return { modes: routingModes.filter(mode => requested.has(mode)), via: [] }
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
export const decisionSignature = (route:CompareRoute) => routeSignature(route)

export function routeTitle(route:CompareRoute) {
  const { stops } = transportChain(route)
  const gateway = route.viaHub?.id ?? (stops.slice(1, -1).join(' → ') ||
    [route.originGateway?.id, route.destGateway?.id].filter(Boolean).join(' → '))
  if (route.businessMeta) {
    const chain = gateway || [route.nodeSequence[0], route.nodeSequence.at(-1)].filter(Boolean).join(' → ')
    return pair(
      [routeRoleLabel(route.businessMeta.role, 'zh'), routeModeTitle(route, 'zh'), chain].filter(Boolean).join(' · '),
      [routeRoleLabel(route.businessMeta.role, 'en'), routeModeTitle(route, 'en'), chain].filter(Boolean).join(' · '),
    )
  }
  return pair(
    [routeModeTitle(route,'zh'), gateway].filter(Boolean).join(' · '),
    [routeModeTitle(route,'en'), gateway].filter(Boolean).join(' · '),
  )
}

export function matchesRouteQuery(route: CompareRoute, query: RouteQuery) {
  if (route.businessMeta) return route.businessMeta.availability === 'available'
  return route.compareGroup === 'disrupted' && (!query.via.length || route.compareRole === 'via')
}
