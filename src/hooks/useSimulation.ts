import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { buildDefaultScenarioBrief } from '../services/simulationContext'
import { mirofishSimulationService } from '../services/mirofishSimulationService'
import type { AgentPersona, AppState } from '../types'
import { useRiskSelection } from './useRiskSelection'

export function useSimulation(state: AppState, setState: Dispatch<SetStateAction<AppState>>) {
  const { selectedEvents: events, laneIds } = useRiskSelection(state)
  const patch = (values: Partial<AppState>) => setState((current) => ({ ...current, ...values }))
  const appliedPersonas = useRef<AgentPersona[]>([])
  const appliedBrief = useRef<string | null>(state.scenarioBrief)
  const [catalogRetry, setCatalogRetry] = useState(0)
  const [manualRun, setManualRun] = useState<{
    personas: AgentPersona[]
    scenarioBrief: string | null
  } | null>(null)
  const consumedRun = useRef<typeof manualRun>(null)

  // Event changes rerun the last applied inputs. Draft edits take effect only on a manual run.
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
    const resolvedBrief = activeBrief ?? buildDefaultScenarioBrief(events, laneIds, state.language)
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
  }, [state.ontology, events, laneIds, manualRun])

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

  return { run, updatePersona, updateScenarioBrief, isManualRun: manualRun !== null }
}
