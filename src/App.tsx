import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { simulation, riskIntelligenceService } from './app/providers'
import { TopBar } from './components/TopBar'
import { RiskIntelligenceView } from './components/stage1/RiskIntelligenceView'
import { buildCopilotReply, CopilotPanel } from './components/CopilotPanel'
import { readBrowserLanes, readProjectLanes } from './services/laneCatalogStorage'
import { isCriticalEvent, topLanes } from './services/scenarioCatalog'
import { buildSearchIndex, evaluate, resolveMatchedEvents } from './services/keywordFilter'
import { readIncludeCritical, readSavedSubscriptions } from './hooks/useSubscriptions'
import { avoidanceCounts, deriveRiskSelection, reconcileAvoidance } from './services/riskSelection'
import { useSimulation } from './hooks/useSimulation'
import { multimodalDataService } from './services/multimodalDataService'
import { buildCompareModel } from './map/compare-model'
import { getRouteParamOverrides } from './services/routeParams'
import { decisionSignature, isCurrentAdoption, laneSelection, matchesRouteQuery, planKey, updateRouteSelection } from './services/routeDecisions'
import type { CompareRoute, RouteMode, RouteQuery } from './map/types'
import { translator } from './i18n'
import { createId } from './id'
import type { AppState, CopilotAction, ReferenceLane, Stage, Theme } from './types'

const NetworkImpactView = lazy(() =>
  import('./components/stage2/NetworkImpactView').then(module => ({ default: module.NetworkImpactView })),
)
const DecisionLabView = lazy(() =>
  import('./components/stage3/DecisionLabView').then(module => ({ default: module.DecisionLabView })),
)
const NetworkAtlasView = lazy(() =>
  import('./components/atlas/NetworkAtlasView').then((module) => ({ default: module.NetworkAtlasView })),
)
const readPreference = (key: string) => localStorage.getItem('resilflow:' + key)
function initialState(): AppState {
  const savedTheme = readPreference('theme')
  const savedBrief = readPreference('scenarioBrief')
  const lanes = readBrowserLanes()
  const feed = riskIntelligenceService.getSnapshot(lanes)
  const initialEval = evaluate(
    buildSearchIndex(feed.events, [], feed.watchlist),
    readSavedSubscriptions(),
  )
  const { matchedEvents } = resolveMatchedEvents(feed.events, initialEval, readIncludeCritical())
  const initialEvents = matchedEvents.filter(isCriticalEvent).map((event) => event.id)
  return {
    stage: 1,
    language: readPreference('language') === 'en' ? 'en' : 'zh',
    theme: savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'system',
    copilotOpen: false,
    events: feed.events,
    feedWindow: feed.window,
    feedSourceMode: feed.sourceMode,
    selectedEventIds: initialEvents,
    ontology: null,
    personas: [],
    sources: feed.sources,
    watchlist: feed.watchlist,
    simulation: null,
    impactReport: null,
    branchId: 'r3-baseline',
    runProgress: null,
    personasDirty: false,
    scenarioBrief: savedBrief && savedBrief.trim() ? savedBrief : null,
    scenarioBriefDirty: false,
    simulationStatus: 'loading',
    simulationError: null,
    decisionView: 'routes',
    routeSelection: { modes: [], via: [] },
    lanes,
    laneId: topLanes.find((id) => lanes.some((lane) => lane.id === id)) ?? lanes[0]?.id ?? '',
    avoidedAnchors: deriveRiskSelection(feed.events, initialEvents).avoidance,
    adoptedRoutes: {},
    strategies: [],
    messages: [],
  }
}
export default function App() {
  const [state, setState] = useState(initialState)
  const [laneEtag, setLaneEtag] = useState<string | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [atlasOpen, setAtlasOpen] = useState(false)
  const [atlasVisited, setAtlasVisited] = useState(false)
  const [playgroundOpen, setPlaygroundOpen] = useState(false)
  const [playgroundVisited, setPlaygroundVisited] = useState(false)
  const latest = useRef(state)
  latest.current = state
  const main = useRef<HTMLElement>(null)
  const t = translator(state.language)
  const [visited, setVisited] = useState<Stage[]>([1])
  const patch = (values: Partial<AppState>) => setState((current) => ({ ...current, ...values }))
  const commitLanes = (lanes: ReferenceLane[], etag: string | null) => {
    setLaneEtag(etag)
    const feed = riskIntelligenceService.getSnapshot(lanes)
    setState((current) => ({
      ...current,
      lanes,
      ontology: current.ontology && simulation.bindLanes(current.ontology, lanes),
      events: feed.events,
      laneId: lanes.some((lane) => lane.id === current.laneId) ? current.laneId : (lanes[0]?.id ?? ''),
    }))
  }
  useEffect(() => {
    const controller = new AbortController()
    void readProjectLanes(controller.signal)
      .then((project) => {
        if (project && !controller.signal.aborted) commitLanes(project.lanes, project.etag)
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false)
      })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    const preference = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const actual = state.theme === 'system' ? (preference.matches ? 'dark' : 'light') : state.theme
      document.documentElement.dataset.theme = actual
      document.documentElement.classList.toggle('dark', actual === 'dark')
    }
    apply()
    preference.addEventListener('change', apply)
    localStorage.setItem('resilflow:theme', state.theme)
    return () => preference.removeEventListener('change', apply)
  }, [state.theme])
  useEffect(() => {
    document.documentElement.lang = state.language === 'zh' ? 'zh-CN' : 'en'
    document.title = `ResilFlow · ${translator(state.language)('studio')}`
    localStorage.setItem('resilflow:language', state.language)
  }, [state.language])
  useEffect(() => {
    try {
      if (state.scenarioBrief === null) localStorage.removeItem('resilflow:scenarioBrief')
      else localStorage.setItem('resilflow:scenarioBrief', state.scenarioBrief)
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }, [state.scenarioBrief])
  useEffect(() => {
    main.current?.scrollTo({ top: 0 })
    window.scrollTo(0, 0)
  }, [state.stage, atlasOpen, playgroundOpen])
  const { run, updatePersona, updateScenarioBrief, isManualRun } = useSimulation(state, setState)

  const setEventIds = (ids: string[]) => {
    const previous = deriveRiskSelection(state.events, state.selectedEventIds)
    const { selectedEvents, laneIds: affected } = deriveRiskSelection(state.events, ids)
    const { avoidedAnchors: nextAvoided, avoidanceOverrides } = reconcileAvoidance(
      previous.selectedEvents, selectedEvents, state.avoidedAnchors, state.avoidanceOverrides ?? [],
    )
    const avoidedAnchors =
      nextAvoided.length === state.avoidedAnchors.length &&
      nextAvoided.every((id, i) => id === state.avoidedAnchors[i])
        ? state.avoidedAnchors
        : nextAvoided
    const laneId =
      affected.length && !affected.includes(state.laneId)
        ? (topLanes.find((id) => affected.includes(id)) ?? affected[0])
        : state.laneId
    patch({
      selectedEventIds: ids,
      avoidedAnchors,
      avoidanceOverrides,
      laneId,
      ...(laneId !== state.laneId && { routeSelection: { modes: state.routeSelection.modes, via: [] } }),
      simulationError: null,
      simulationStatus: state.ontology ? 'loading' : state.simulationStatus,
    })
  }
  const toggleEvent = (id: string) =>
    setEventIds(
      state.selectedEventIds.includes(id)
        ? state.selectedEventIds.filter((item) => item !== id)
        : [...state.selectedEventIds, id],
    )
  const go = (stage: Stage) => {
    setAtlasOpen(false)
    setPlaygroundOpen(false)
    setVisited((current) => (current.includes(stage) ? current : [...current, stage]))
    patch({ stage })
  }
  const togglePlayground = () => {
    setPlaygroundVisited(true)
    setAtlasOpen(false)
    setPlaygroundOpen((open) => !open)
  }
  const openPlayground = (opts?: {
    view?: 'routes' | 'nodes'
    laneId?: string
    modes?: RouteMode[]
    strategies?: string[]
    avoid?: string[]
    routeSelection?: Partial<AppState['routeSelection']>
  }) => {
    setPlaygroundVisited(true)
    setAtlasOpen(false)
    setPlaygroundOpen(true)
    if (!opts) return
    setState((current) => {
      const nextLaneId = opts.laneId ?? current.laneId
      return {
        ...current,
        ...(opts.view ? { decisionView: opts.view } : {}),
        laneId: nextLaneId,
        ...(opts.avoid ? {
          avoidedAnchors: [...new Set(opts.avoid)],
          avoidanceOverrides: [...avoidanceCounts(deriveRiskSelection(current.events, current.selectedEventIds).selectedEvents).keys()],
        } : {}),
        ...(opts.strategies ? { strategies: opts.strategies } : {}),
        routeSelection: opts.routeSelection
          ? { ...current.routeSelection, ...opts.routeSelection }
          : opts.laneId
            ? laneSelection(opts.modes ?? current.routeSelection.modes)
            : current.routeSelection,
      }
    })
  }
  const openAffectedLane = (laneId: string, mode?: RouteMode) => {
    const modes = mode ? [mode] : deriveRiskSelection(state.events, state.selectedEventIds).impacts
      .filter(impact => impact.id === laneId)
      .map(impact => impact.mode)
    openPlayground({ view: 'routes', laneId, modes })
  }
  const setTheme = (theme: Theme) => patch({ theme })
  const toggleAtlas = () => {
    setAtlasVisited(true)
    setPlaygroundOpen(false)
    setAtlasOpen((open) => !open)
  }
  const openAtlas = () => {
    setAtlasVisited(true)
    setPlaygroundOpen(false)
    setAtlasOpen(true)
  }
  const setLane = (laneId: string) =>
    patch({ laneId, routeSelection: { modes: state.routeSelection.modes, via: [] } })
  const toggleAvoid = (id: string) =>
    setState((current) => ({
      ...current,
      avoidanceOverrides: [...new Set([...(current.avoidanceOverrides ?? []), id])],
      avoidedAnchors: current.avoidedAnchors.includes(id)
        ? current.avoidedAnchors.filter((item) => item !== id)
        : [...current.avoidedAnchors, id],
    }))
  const setRouteSelection = (changes: Partial<AppState['routeSelection']>) =>
    setState((current) => ({
      ...current,
      routeSelection: updateRouteSelection(current.routeSelection, changes),
    }))
  const adopt = (query: RouteQuery, option: CompareRoute, force = false) => {
    if (!matchesRouteQuery(option, query)) return
    const lane = planKey(query, state.lanes)
    const overrides = getRouteParamOverrides()
    setState((current) => {
      const adoptedRoutes = { ...current.adoptedRoutes }
      if (!force && isCurrentAdoption(adoptedRoutes[lane], option, overrides)) delete adoptedRoutes[lane]
      else adoptedRoutes[lane] = { query, option, overrides }
      return { ...current, adoptedRoutes }
    })
  }
  const toggleStrategy = (id: string) =>
    patch({
      strategies: state.strategies.includes(id)
        ? state.strategies.filter((item) => item !== id)
        : [...state.strategies, id],
    })
  const send = (question: string, intent?: string) => {
    const userId = createId()
    const replyId = createId()
    setState((current) => ({
      ...current,
      messages: [
        ...current.messages,
        { id: userId, role: 'user', text: question },
        { id: replyId, role: 'assistant', text: state.language === 'zh' ? '正在查询…' : 'Looking up…' },
      ],
    }))
    void buildCopilotReply(state, question, intent)
      .catch(() => ({
        role: 'assistant' as const,
        text:
          state.language === 'zh'
            ? '路线数据加载失败，请重试。'
            : 'Route data could not load. Please try again.',
      }))
      .then((reply) =>
        setState((current) => ({
          ...current,
          messages: current.messages.map((message) =>
            message.id === replyId ? { ...reply, id: replyId } : message,
          ),
        })),
      )
  }
  const execute = async (action: CopilotAction): Promise<boolean> => {
    switch (action.type) {
      case 'events':
        setEventIds([...new Set([...state.selectedEventIds, ...action.ids])])
        return true
      case 'stage':
        go(action.stage)
        return true
      case 'playground':
        openPlayground({ view: action.view })
        return true
      case 'run':
        return run()
      case 'route': {
        const avoid = latest.current.avoidedAnchors
        const overrides = getRouteParamOverrides()
        const query = { ...action.query, avoid }
        const comparison = await multimodalDataService.compare(query).catch(() => undefined)
        if (!comparison) return false
        const option = buildCompareModel(comparison).disruptedRoutes.find(
          (route) => matchesRouteQuery(route, query) && decisionSignature(route) === action.option,
        )
        if (!option || latest.current.avoidedAnchors !== avoid || getRouteParamOverrides() !== overrides) return false
        adopt(query, option, true)
        openPlayground({
          view: 'routes',
          routeSelection: { from: query.from, to: query.to, modes: query.modes, via: query.via, segmentModes: query.segmentModes },
        })
        return true
      }
      case 'node':
        if (!state.strategies.includes(action.id)) toggleStrategy(action.id)
        openPlayground({ view: 'nodes' })
        return true
    }
  }
  return (
    <div className={`app ${state.copilotOpen ? 'copilot-open' : ''}`}>
      <TopBar
        state={state}
        isManualRun={isManualRun}
        atlasOpen={atlasOpen}
        playgroundOpen={playgroundOpen}
        toggleAtlas={toggleAtlas}
        togglePlayground={togglePlayground}
        go={go}
        setTheme={setTheme}
        toggleLanguage={() => patch({ language: state.language === 'zh' ? 'en' : 'zh' })}
        toggleCopilot={() => patch({ copilotOpen: !state.copilotOpen })}
      />
      <main ref={main} className="workspace" aria-label={t('studio')}>
        <div hidden={state.stage !== 1 || atlasOpen || playgroundOpen}>
          <RiskIntelligenceView
            state={state}
            setEventIds={setEventIds}
            toggleEvent={toggleEvent}
            toggleAvoid={toggleAvoid}
            openAtlas={openAtlas}
            goNext={() => go(2)}
            openLane={openAffectedLane}
            setSources={(sources) => patch({ sources })}
          />
        </div>
        {visited.includes(2) && (
          <div hidden={state.stage !== 2 || atlasOpen || playgroundOpen}>
            <Suspense fallback={<p role="status">{t('stage2')}…</p>}>
              <NetworkImpactView
                state={state}
                isManualRun={isManualRun}
                go={go}
                openPlayground={openPlayground}
                openLane={openAffectedLane}
                toggleEvent={toggleEvent}
                run={run}
                setBranch={(branchId) => patch({ branchId })}
                updatePersona={updatePersona}
                updateScenarioBrief={updateScenarioBrief}
              />
            </Suspense>
          </div>
        )}
        {playgroundVisited && (
          <div hidden={!playgroundOpen}>
            <Suspense fallback={<p role="status">{t('playground')}…</p>}>
              <DecisionLabView
                state={state}
                setView={(decisionView) => patch({ decisionView })}
                setLane={setLane}
                setRouteSelection={setRouteSelection}
                toggleAvoid={toggleAvoid}
                adopt={adopt}
                savePlans={(meaPlans) => patch({ meaPlans })}
                selectHubs={(meaHubs) => patch({ meaHubs })}
              />
            </Suspense>
          </div>
        )}
        {atlasVisited && (
          <div hidden={!atlasOpen}>
            <Suspense
              fallback={
                <p role="status">
                  {state.language === 'zh' ? '正在加载全球航网…' : 'Loading Network Atlas…'}
                </p>
              }
            >
              <NetworkAtlasView
                language={state.language}
                lanes={state.lanes}
                laneEtag={laneEtag}
                catalogLoading={catalogLoading}
                onSaveLanes={commitLanes}
                avoidedAnchors={state.avoidedAnchors}
                toggleAvoid={toggleAvoid}
                openLane={(laneId) => openPlayground({ view: 'routes', laneId })}
                setEndpoint={(end, id) =>
                  openPlayground({
                    view: 'routes',
                    routeSelection: { ...state.routeSelection, [end]: id },
                  })
                }
              />
            </Suspense>
          </div>
        )}
      </main>
      <CopilotPanel
        state={state}
        atlasOpen={atlasOpen}
        playgroundOpen={playgroundOpen}
        close={() => patch({ copilotOpen: false })}
        send={send}
        execute={execute}
      />
    </div>
  )
}
