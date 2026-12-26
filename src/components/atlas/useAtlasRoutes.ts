import { useMemo } from 'react'
import type { CompareData } from '../../map/types'
import type { Mode, ReferenceLane, RouteRole } from '../../types'
import {
  catalogRoutes,
  compareLane,
  geographicRoute,
  laneEndpoints,
  type GraphNodeIndex,
} from '../../services/laneRoutes'
import {
  multimodalDataService,
  useMapResource,
  useRouteParamOverrides,
} from '../../services/multimodalDataService'

const empty: never[] = []
function overviewRoutes(
  lane: ReferenceLane,
  ids: GraphNodeIndex,
  mode: Mode | 'all',
  role: RouteRole | 'all',
  candidates: Parameters<typeof catalogRoutes>[2] = [],
  precomputed?: Parameters<typeof catalogRoutes>[3],
) {
  const paths = catalogRoutes(lane, ids, candidates, precomputed).filter(
    (route) => route.legs.length > 0 && (mode === 'all' || route.mode === mode),
  )
  return (['primary', 'alternate', 'secondary_alternate'] as const).flatMap((value) => {
    if (role !== 'all' && role !== value) return []
    const eligible = paths.filter((route) => route.routeRole === value)
    return eligible.find(geographicRoute) ?? eligible.slice(0, 1)
  })
}

export function useAtlasRoutes({
  working,
  ids,
  mapOrigin,
  mapMode,
  mapRole,
  showLanes,
  catalogReady,
  editedLane,
  comparison,
}: {
  working: ReferenceLane[]
  ids: GraphNodeIndex
  mapOrigin: string
  mapMode: Mode | 'all'
  mapRole: RouteRole | 'all'
  showLanes: boolean
  catalogReady: boolean
  editedLane?: ReferenceLane
  comparison?: CompareData
}) {
  const hasEditor = Boolean(editedLane)
  const overviewLanes = useMemo(
    () =>
      working.filter((lane) => {
        const { from, to } = laneEndpoints(lane, ids)
        return (
          from !== to &&
          (!mapOrigin || from === mapOrigin) &&
          Object.entries(lane.modes).some(
            ([mode, data]) =>
              (mapMode === 'all' || mode === mapMode) &&
              data.paths.some((path) => mapRole === 'all' || path.role === mapRole),
          )
        )
      }),
    [working, ids, mapOrigin, mapMode, mapRole],
  )
  const overrides = useRouteParamOverrides()
  const laneGeoms = useMapResource(multimodalDataService.laneGeometries)
  const precomputed = laneGeoms?.data
  const loadOverview = useMemo(() => {
    if (!catalogReady || !showLanes || hasEditor || !overviewLanes.length || precomputed) return undefined
    return async () => {
      const results = await Promise.allSettled(overviewLanes.map((lane) => compareLane(lane, ids)))
      return {
        routes: results.flatMap((result, index) => {
          const data = result.status === 'fulfilled' ? result.value : undefined
          const candidates = data ? [...data.baseline, ...data.alternatives, ...data.landSubstitutions] : []
          return overviewRoutes(overviewLanes[index], ids, mapMode, mapRole, candidates, precomputed)
        }),
        routerUnavailable: results.some((result) => result.status === 'rejected'),
      }
    }
  }, [catalogReady, showLanes, overviewLanes, ids, mapMode, mapRole, hasEditor, overrides, precomputed])
  const overview = useMapResource(loadOverview)
  const catalogOverview = useMemo(
    () =>
      showLanes && !hasEditor
        ? overviewLanes.flatMap((lane) => overviewRoutes(lane, ids, mapMode, mapRole, [], precomputed))
        : empty,
    [overviewLanes, ids, mapMode, mapRole, showLanes, hasEditor, precomputed],
  )
  const focusedRoutes = useMemo(() => {
    if (!editedLane || !showLanes) return empty
    const data = comparison
    return catalogRoutes(
      editedLane,
      ids,
      data ? [...data.baseline, ...data.alternatives, ...data.landSubstitutions] : [],
      precomputed,
    ).filter((route) => route.legs.length > 0)
  }, [editedLane, ids, comparison, showLanes, precomputed])
  return {
    focusedRoutes,
    overviewRoutes: overview?.data?.routes ?? catalogOverview,
    routerUnavailable: overview?.data?.routerUnavailable,
    loadingOverview: Boolean(loadOverview && !overview),
  }
}
