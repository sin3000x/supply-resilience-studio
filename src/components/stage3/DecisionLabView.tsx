import { useMemo } from 'react'
import { Network, Route } from 'lucide-react'
import { NetworkLab } from './NetworkLab'
import { planNetwork, presets, markets } from '../../domain/meaPlanning'
import { multimodalDataService } from '../../services/multimodalDataService'
import { useMapResource, useRouteParamOverrides } from '../../hooks/useMapResource'
import { activeBranch } from '../../services/simulationContext'
import { decisionSignature, sameParams } from '../../services/routeDecisions'
import { recheckBusinessRoute } from '../../services/businessBackupEvaluation'
import { translator } from '../../i18n'
import { routeSignature } from '../../map/compare-model'
import type { AirspaceGeometry, CompareRoute, GraphNode, RouteQuery } from '../../map/types'
import type { AppState, Language, ReferenceLane } from '../../types'
import { Tabs } from '../ui'
import { RouteLab } from './RouteLab'

const emptyGraphNodes: GraphNode[] = []
const emptyAirspaces: AirspaceGeometry[] = []
const fetchAirspaces = () => multimodalDataService.layer('airspace')
const sameAvoidance = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id))

async function recheckRoute(
  query: RouteQuery,
  option: CompareRoute,
  avoid: string[],
  lanes: ReferenceLane[],
  nodes: GraphNode[],
  spaces: AirspaceGeometry[],
  language: Language,
) {
  if (option.businessMeta || option.catalogPathId) {
    return recheckBusinessRoute(option, lanes, nodes, avoid, spaces, language)
  }
  const comparison = await multimodalDataService.compare({ ...query, avoid }).catch(() => undefined)
  if (!comparison) return 'unconfirmed'
  const candidates = query.via.length
    ? (comparison.viaRoutes ?? [])
    : [...comparison.alternatives, ...comparison.landSubstitutions]
  const signature = decisionSignature(option)
  if (candidates.some((route) => routeSignature(route) === signature)) return 'available'
  return comparison.affected.some((route) => routeSignature(route) === signature) ? 'affected' : 'unconfirmed'
}

export function DecisionLabView({
  state,
  setView,
  setLane,
  setRouteSelection,
  toggleAvoid,
  adopt,
  savePlans,
  selectHubs,
}: {
  state: AppState
  setView: (view: AppState['decisionView']) => void
  setLane: (id: string) => void
  setRouteSelection: (changes: Partial<AppState['routeSelection']>) => void
  toggleAvoid: (id: string) => void
  adopt: (query: RouteQuery, option: CompareRoute) => void
  savePlans: (plans: typeof presets) => void
  selectHubs: (ids: string[]) => void
}) {
  const lang = state.language
  const t = translator(lang)
  const view = state.decisionView
  const branch = activeBranch(state.simulation, state.branchId)
  const ids = state.meaHubs ?? presets[2].ids
  const plan = planNetwork(ids)
  const overrides = useRouteParamOverrides()
  const graphNodes = useMapResource(multimodalDataService.nodes)
  const airspaces = useMapResource(fetchAirspaces)
  const entries = useMemo(() => Object.entries(state.adoptedRoutes), [state.adoptedRoutes])
  const avoid = state.avoidedAnchors
  const loadChecks = useMemo(() => {
    const changed = entries.filter(([, saved]) =>
      sameParams(saved, overrides) && !sameAvoidance(saved.query.avoid, avoid))
    if (!changed.length) return undefined
    return async () => new Map(await Promise.all(changed.map(async ([lane, { query, option }]) => {
      const status = await recheckRoute(query, option, avoid, state.lanes,
        graphNodes?.data ?? emptyGraphNodes, airspaces?.data ?? emptyAirspaces, lang)
      return [lane, status] as const
    })))
  }, [entries, avoid, overrides, state.lanes, graphNodes?.data, airspaces?.data, lang])
  const checks = useMapResource(loadChecks)
  const allAdopted = entries.map(([lane, decision]) => ({
    lane,
    ...decision,
    status: !sameParams(decision, overrides) ? 'needs-confirmation'
      : sameAvoidance(decision.query.avoid, avoid) ? 'available'
      : (checks?.data?.get(lane) ?? 'checking'),
  }))
  const pending = allAdopted.filter(route => route.status === 'needs-confirmation').length
  const checkingRoutes = allAdopted.some((route) => route.status === 'checking')
  const exportPackage = () => {
    const payload = {
      scenario: t('scenario'),
      asOf: state.feedWindow.end,
      units: { currency: 'USD' },
      selectedEvents: state.selectedEventIds,
      branch,
      mockNetwork: {
        scenario: '迪拜杰贝阿里仓停运',
        durationDays: 90,
        markets,
        costUnit: '10,000 USD / 90 days',
        dailyPlan: plan,
      },
      avoidedAnchors: state.avoidedAnchors,
      currentRouteOverrides: overrides,
      routes: allAdopted,
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'resilflow-decision-package.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="stage-view">
      <div className="page-heading lab-heading">
        <h1>{t('playground')}</h1>
        <Tabs
          className="decision-tabs"
          value={view}
          onChange={setView}
          items={[
            {
              id: 'routes',
              label: (
                <>
                  <Route size={15} />
                  {t('routeLab')}
                </>
              ),
            },
            {
              id: 'nodes',
              label: (
                <>
                  <Network size={15} />
                  {t('nodeLab')}
                </>
              ),
            },
          ]}
        />
        <span className="muted" role="status">
          {view === 'nodes'
            ? '独立 Mock 场景 · 未接入实时库存或路由'
            : `本次试算 · 已采纳 ${entries.length - pending} 条线路${pending ? ` · 参数已变，${pending} 条待重新确认` : ''}`}
        </span>
      </div>
      {view === 'routes' && (
        <RouteLab
          state={state}
          setLane={setLane}
          setRouteSelection={setRouteSelection}
          toggleAvoid={toggleAvoid}
          adopt={adopt}
        />
      )}
      {view === 'nodes' && (
        <NetworkLab
          ids={ids}
          plan={plan}
          saved={state.meaPlans ?? []}
          save={savePlans}
          select={selectHubs}
          exporting={checkingRoutes}
          download={exportPackage}
        />
      )}
    </div>
  )
}
