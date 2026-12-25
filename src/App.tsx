import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { TopBar } from './components/TopBar'
import { RiskIntelligenceView } from './components/stage1/RiskIntelligenceView'
import { NetworkImpactView } from './components/stage2/NetworkImpactView'
import { DecisionLabView } from './components/stage3/DecisionLabView'
import { buildCopilotReply, CopilotPanel } from './components/CopilotPanel'
import { readBrowserLanes, readProjectLanes } from './services/laneCatalogStorage'
import { topLanes, uniqueLanes } from './services/scenarioCatalog'
import {
  deriveAvoidanceAnchors,
  deriveSelectedImpacts,
  riskIntelligenceService,
} from './services/riskIntelligenceService'
import { buildDefaultScenarioBrief } from './services/simulationContext'
import { mirofishSimulationService } from './services/mirofishSimulationService'
import { multimodalDataService } from './services/multimodalDataService'
import { buildCompareModel } from './map/compare-model'
import { decisionSignature, matchesRouteQuery, planKey } from './services/routeDecisions'
import type { CompareRoute, RouteQuery } from './map/types'
import { translator } from './i18n'
import { createId } from './id'
import type { AgentPersona, AppState, CopilotAction, ReferenceLane, Stage, Theme } from './types'

const NetworkAtlasView = lazy(() =>
  import('./components/atlas/NetworkAtlasView').then((module) => ({ default: module.NetworkAtlasView })),
)
const readPreference = (key: string) => localStorage.getItem('resilflow:' + key)
function initialState(): AppState {
  const savedTheme = readPreference('theme')
  const savedBrief = readPreference('scenarioBrief')
  const lanes = readBrowserLanes()
  const feed = riskIntelligenceService.getSnapshot(lanes)
  const initialEvents = feed.events.slice(0, 2).map((event) => event.id)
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
    avoidedAnchors: deriveAvoidanceAnchors(feed.events, initialEvents),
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
  const appliedPersonas = useRef<AgentPersona[]>([])
  const appliedBrief = useRef<string | null>(state.scenarioBrief)
  const [catalogRetry, setCatalogRetry] = useState(0)
  const [manualRun, setManualRun] = useState<{ personas: AgentPersona[]; scenarioBrief: string | null } | null>(null)
  const consumedRun = useRef<typeof manualRun>(null)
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
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      mirofishSimulationService.getOntologyGraph(controller.signal),
      mirofishSimulationService.getAgentPersonas(controller.signal),
      mirofishSimulationService.getImpactReport?.(controller.signal) ?? Promise.resolve(null),
    ])
      .then(([ontology, personas, impactReport]) => {
        if (controller.signal.aborted) return
        appliedPersonas.current = personas
        patch({ ontology, personas, impactReport })
      })
      .catch((error) => {
        if (!controller.signal.aborted) patch({ simulationStatus: 'error', simulationError: String(error) })
      })
    return () => controller.abort()
  }, [catalogRetry])

  useEffect(() => {
    if (!state.ontology) return
    const controller = new AbortController()
    const input =
      manualRun && manualRun !== consumedRun.current ? manualRun.personas : appliedPersonas.current
    const activeBrief =
      manualRun && manualRun !== consumedRun.current ? manualRun.scenarioBrief : appliedBrief.current
    const selected = new Set(state.selectedEventIds)
    const events = state.events.filter((event) => selected.has(event.id))
    const resolvedBrief =
      activeBrief ??
      buildDefaultScenarioBrief(
        events,
        uniqueLanes(deriveSelectedImpacts(state.events, state.selectedEventIds)),
        latest.current.language,
      )
    patch({ runProgress: 0, simulationStatus: 'loading', simulationError: null })
    void mirofishSimulationService
      .runSimulation(
        { events, personas: input, scenarioBrief: resolvedBrief },
        {
          signal: controller.signal,
          onProgress: (runProgress) => {
            if (!controller.signal.aborted) patch({ runProgress })
          },
        },
      )
      .then((simulation) => {
        if (controller.signal.aborted) return
        consumedRun.current = manualRun
        appliedPersonas.current = input
        appliedBrief.current = activeBrief
        setState((current) => ({
          ...current,
          simulation,
          runProgress: null,
          simulationStatus: 'ready',
          personasDirty: current.personas !== input,
          scenarioBriefDirty: current.scenarioBrief !== activeBrief,
        }))
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        consumedRun.current = manualRun
        patch({ runProgress: null, simulationStatus: 'error', simulationError: String(error) })
      })
    return () => controller.abort()
  }, [state.ontology, state.selectedEventIds, state.events, manualRun])

  const setEventIds = (ids: string[]) => {
    const before = deriveAvoidanceAnchors(state.events, state.selectedEventIds)
    const after = deriveAvoidanceAnchors(state.events, ids)
    const nextAvoided = [
      ...new Set([
        ...state.avoidedAnchors.filter((id) => !before.includes(id) || after.includes(id)),
        ...after.filter((id) => !before.includes(id)),
      ]),
    ]
    const avoidedAnchors =
      nextAvoided.length === state.avoidedAnchors.length &&
      nextAvoided.every((id, i) => id === state.avoidedAnchors[i])
        ? state.avoidedAnchors
        : nextAvoided
    const affected = uniqueLanes(deriveSelectedImpacts(state.events, ids))
    const laneId =
      affected.length && !affected.includes(state.laneId)
        ? (topLanes.find((id) => affected.includes(id)) ?? affected[0])
        : state.laneId
    patch({
      selectedEventIds: ids,
      avoidedAnchors,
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
      const laneChanged = nextLaneId !== current.laneId
      return {
        ...current,
        ...(opts.view ? { decisionView: opts.view } : {}),
        laneId: nextLaneId,
        ...(opts.avoid ? { avoidedAnchors: opts.avoid } : {}),
        ...(opts.strategies ? { strategies: opts.strategies } : {}),
        routeSelection: opts.routeSelection
          ? { ...current.routeSelection, ...opts.routeSelection }
          : laneChanged
            ? { modes: current.routeSelection.modes, via: [] }
            : current.routeSelection,
      }
    })
  }
  const setTheme = (theme: Theme) => patch({ theme })
  const run = () => {
    if (state.runProgress !== null || state.simulationStatus === 'loading') return false
    if (!state.ontology) {
      patch({ simulationStatus: 'loading', simulationError: null })
      setCatalogRetry((count) => count + 1)
      return true
    }
    setManualRun({ personas: state.personas, scenarioBrief: state.scenarioBrief })
    patch({ runProgress: 0, simulationStatus: 'loading' })
    return true
  }
  const updatePersona = (id: string, changes: Partial<Pick<AgentPersona, 'stance' | 'enabled'>>) =>
    patch({
      personas: state.personas.map((persona) => (persona.id === id ? { ...persona, ...changes } : persona)),
      personasDirty: true,
    })
  const updateScenarioBrief = (scenarioBrief: string | null) =>
    patch({
      scenarioBrief,
      scenarioBriefDirty: scenarioBrief !== appliedBrief.current,
    })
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
      avoidedAnchors: current.avoidedAnchors.includes(id)
        ? current.avoidedAnchors.filter((item) => item !== id)
        : [...current.avoidedAnchors, id],
    }))
  const setRouteSelection = (changes: Partial<AppState['routeSelection']>) =>
    setState((current) => ({ ...current, routeSelection: { ...current.routeSelection, ...changes } }))
  const adopt = (query: RouteQuery, option: CompareRoute, force = false) => {
    if (!matchesRouteQuery(option, query)) return
    const lane = planKey(query, state.lanes)
    setState((current) => {
      const adoptedRoutes = { ...current.adoptedRoutes }
      if (
        !force &&
        adoptedRoutes[lane] &&
        decisionSignature(adoptedRoutes[lane].option) === decisionSignature(option)
      )
        delete adoptedRoutes[lane]
      else adoptedRoutes[lane] = { query, option }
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
        const query = { ...action.query, avoid }
        const comparison = await multimodalDataService.compare(query).catch(() => undefined)
        if (!comparison) return false
        const option = buildCompareModel(comparison).disruptedRoutes.find(
          (route) => matchesRouteQuery(route, query) && decisionSignature(route) === action.option,
        )
        if (!option || latest.current.avoidedAnchors !== avoid) return false
        adopt(query, option, true)
        openPlayground({
          view: 'routes',
          routeSelection: { from: query.from, to: query.to, modes: query.modes, via: query.via },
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
            toggleEvent={toggleEvent}
            openAtlas={openAtlas}
            goNext={() => go(2)}
            goDecision={() => openPlayground({ view: 'routes' })}
            openLane={(laneId) => openPlayground({ view: 'routes', laneId })}
            setSources={(sources) => patch({ sources })}
            setWatchlist={(watchlist) => patch({ watchlist })}
          />
        </div>
        {visited.includes(2) && (
          <div hidden={state.stage !== 2 || atlasOpen || playgroundOpen}>
            <NetworkImpactView
              state={state}
              isManualRun={manualRun !== null}
              go={go}
              openPlayground={openPlayground}
              toggleEvent={toggleEvent}
              run={run}
              setBranch={(branchId) => patch({ branchId })}
              updatePersona={updatePersona}
              updateScenarioBrief={updateScenarioBrief}
            />
          </div>
        )}
        {playgroundVisited && (
          <div hidden={!playgroundOpen}>
            <DecisionLabView
              state={state}
              setView={(decisionView) => patch({ decisionView })}
              setLane={setLane}
              setRouteSelection={setRouteSelection}
              toggleAvoid={toggleAvoid}
              adopt={adopt}
              toggleStrategy={toggleStrategy}
            />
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
