import { laneById, laneLabel, sites } from '../data/demoScenario'
import { pair } from '../i18n'
import { modeTitle } from '../map/mode-labels'
import { routeSignature } from '../map/compare-model'
import type { CompareRoute, RouteQuery } from '../map/types'
import type { AppState, Language } from '../types'

export function currentRouteQuery(state: AppState, laneId = state.laneId): RouteQuery {
  const lane = laneById[laneId]
  const [origin,destination] = laneId.split('-')
  const from = (lane && sites[lane.origin]?.split(':').at(-1)) || origin
  const to = (lane && sites[lane.destination]?.split(':').at(-1)) || destination
  return {
    from:laneId === state.laneId ? state.routeSelection.from ?? from : from,
    to:laneId === state.laneId ? state.routeSelection.to ?? to : to,
    via:laneId === state.laneId ? state.routeSelection.via : [],
    modes:state.routeSelection.modes,
    avoid:state.avoidedAnchors,
  }
}
export function planKey(query:Pick<RouteQuery,'from'|'to'>) {
  const lane=`${query.from}-${query.to}`
  return laneById[lane] ? lane : `${query.from} → ${query.to}`
}
export const planLabel = (query:RouteQuery, language:Language) => laneLabel(planKey(query),language)
export const decisionSignature = (route:CompareRoute) => routeSignature(route)

export function routeTitle(route:CompareRoute) {
  const gateway=route.viaHub?.id ?? [route.originGateway?.id,route.destGateway?.id].filter(Boolean).join(' → ')
  return pair(
    [modeTitle(route.mode,'zh'), gateway].filter(Boolean).join(' · '),
    [modeTitle(route.mode,'en'), gateway].filter(Boolean).join(' · '),
  )
}
