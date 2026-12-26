import { useMemo } from 'react'
import { deriveRiskSelection } from '../services/riskSelection'
import type { AppState } from '../types'

export function useRiskSelection({
  events,
  selectedEventIds,
}: Pick<AppState, 'events' | 'selectedEventIds'>) {
  return useMemo(() => deriveRiskSelection(events, selectedEventIds), [events, selectedEventIds])
}
