import { endpointAnchor, laneLabel, lanes as bundledLanes, sites } from '../data/demoScenario'
import { pair } from '../i18n'
import { routeModeTitle } from '../map/mode-labels'
import { routeSignature } from '../map/compare-model'
import type { CompareRoute, RouteQuery } from '../map/types'
import type { AppState, Language, ReferenceLane } from '../types'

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
  const gateway=route.viaHub?.id ?? [route.originGateway?.id,route.destGateway?.id].filter(Boolean).join(' → ')
  return pair(
    [routeModeTitle(route,'zh'), gateway].filter(Boolean).join(' · '),
    [routeModeTitle(route,'en'), gateway].filter(Boolean).join(' · '),
  )
}

export function matchesRouteQuery(route: CompareRoute, query: RouteQuery) {
  return route.compareGroup === 'disrupted' && (!query.via.length || route.compareRole === 'via')
}
