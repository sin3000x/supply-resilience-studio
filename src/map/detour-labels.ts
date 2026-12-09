import type { Language } from '../types'
import type { Leg, Route, RouteMode } from './types'

export function withDetourEstimate(summary: string, leg: Leg, language: Language) {
  if (!leg.detourEstimated) return summary
  return language === 'zh' ? `${summary}（绕行估算）` : `${summary} (estimated detour)`
}

export function detourChipLabels(route: Route<RouteMode>, nameForId: (id: string) => string | undefined, language: Language) {
  const ids = route.detouredAround ?? route.legs.flatMap(leg => leg.detouredAround ?? [])
  return [...new Set(ids)].map(id => {
    const name = nameForId(id) ?? id
    return language === 'zh' ? `绕开 ${name}（估算）` : `Bypasses ${name} (estimated)`
  })
}
