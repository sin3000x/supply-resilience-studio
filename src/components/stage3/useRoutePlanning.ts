import { useMemo, useState } from 'react'
import { useGraphNodes } from '../../hooks/useGraphNodes'
import type { AppState } from '../../types'
import { transportChain } from '../../map/mode-labels'
import type { CompareRoute, RouteMode, RoutingMode } from '../../map/types'
import { routeSignature } from '../../map/compare-model'
import { currentRouteQuery, planKey } from '../../services/routeDecisions'
import { multimodalDataService } from '../../services/multimodalDataService'
import { useMapResource, useRouteParamOverrides } from '../../hooks/useMapResource'
import { evaluateBusinessLane, type RouteObjective } from '../../services/businessBackupEvaluation'

const empty: never[] = []
const fetchSpaces = () => multimodalDataService.layer('airspace')

function routeMatchesModes(mode: RouteMode, modes: readonly RoutingMode[]): boolean {
  if (modes.includes(mode as RoutingMode)) return true
  if (mode === 'air-sea' || mode === 'rail-sea') {
    return modes.includes('sea') && modes.includes('road') && modes.includes(mode === 'air-sea' ? 'air' : 'rail')
  }
  if (mode === 'sea-air') return modes.includes('sea') && modes.includes('air')
  if (mode === 'sea-land') return modes.includes('sea') && (modes.includes('rail') || modes.includes('road'))
  return false
}

export function useRoutePlanning(state: AppState) {
  const { language } = state
  const [objective, setObjective] = useState<RouteObjective>('fastest')
  const { catalog, nodes, ids, byId, rememberNodes: remember } = useGraphNodes('search-first')
  const spaces = useMapResource(fetchSpaces)
  const laneGeometries = useMapResource(multimodalDataService.laneGeometries)
  const query = useMemo(
    () => currentRouteQuery(state),
    [state.lanes, state.laneId, state.routeSelection, state.avoidedAnchors],
  )
  const viewKey = `${query.from}/${query.to}/${query.via.join('/')}/${query.segmentModes?.join('/') ?? ''}`
  const overrides = useRouteParamOverrides()
  const [attempt, setAttempt] = useState(0)
  const fetchRoutes = useMemo(() => () => multimodalDataService.routes(query), [query, attempt, overrides])
  const routesResult = useMapResource(
    query.from && query.to && query.modes.length ? fetchRoutes : undefined,
    { keepPreviousData: true, resetKey: viewKey },
  )
  const isFetchingRoutes = Boolean(
    query.from && query.to && query.modes.length && routesResult?.load !== fetchRoutes,
  )
  const current = planKey(query, state.lanes)
  const avoided = useMemo(() => state.avoidedAnchors.map(ids.router), [state.avoidedAnchors, ids])
  const routeAvoid = !isFetchingRoutes && !routesResult?.error ? routesResult?.data?.avoid ?? avoided : avoided
  const systemRoutes = useMemo<CompareRoute[]>(() => {
    const raw = routesResult?.error ? empty : routesResult?.data?.routes ?? empty
    const filtered = isFetchingRoutes
      ? raw.filter((route) => routeMatchesModes(transportChain(route).key, query.modes))
      : raw
    const hasVia = query.via.length > 0
    const hasAvoid = routeAvoid.length > 0
    return filtered.map((route) => ({
      ...route,
      routeId: `${hasVia ? 'via' : 'alt'}::${route.routeId}`,
      rawRouteId: route.routeId,
      compareGroup: 'disrupted' as const,
      compareRole: hasVia ? 'via' : hasAvoid ? 'detour' : 'unchanged',
      signature: routeSignature(route),
    }))
  }, [routesResult?.error, routesResult?.data?.routes, isFetchingRoutes, query.modes, query.via.length, routeAvoid.length])
  const businessEval = useMemo(
    () =>
      evaluateBusinessLane({
        objective,
        query,
        lanes: state.lanes,
        nodes,
        precomputed: laneGeometries?.data,
        systemRoutes,
        avoidIds: routeAvoid,
        spaces: spaces?.data,
        overrides,
        language,
      }),
    [
      objective,
      query,
      state.lanes,
      nodes,
      laneGeometries?.data,
      systemRoutes,
      routeAvoid,
      spaces?.data,
      overrides,
      language,
    ],
  )
  const businessRoutes = useMemo(() => businessEval.backups.map((item) => item.route), [businessEval.backups])
  const badgeByRouteId = useMemo(() => {
    const map = new Map<string, string>()
    // Keep catalog numbers even when filtering hides earlier backups.
    let number = 0
    for (const mode of Object.values(businessEval.lane?.modes ?? {})) {
      for (const path of mode?.paths ?? []) {
        if (path.role !== 'primary') map.set(`biz::${path.id}`, `B${++number}`)
      }
    }
    systemRoutes.forEach((route, i) => map.set(route.routeId, `S${i + 1}`))
    return map
  }, [businessEval.lane, systemRoutes])
  return {
    objective,
    setObjective,
    catalog,
    ids,
    byId,
    remember,
    spaces,
    query,
    viewKey,
    current,
    overrides,
    avoided,
    routeAvoid,
    routesResult,
    isFetchingRoutes,
    systemRoutes,
    businessRoutes,
    businessEval,
    badgeByRouteId,
    retry: () => setAttempt((value) => value + 1),
  }
}
