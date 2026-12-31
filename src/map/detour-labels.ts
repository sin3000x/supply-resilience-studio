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

export function detourTooltip(
  leg: Pick<Leg, 'detourEstimated' | 'detouredAround'>,
  language: Language,
  nameForId?: (id: string) => string | undefined,
) {
  if (!leg.detourEstimated) return ''
  const names = [...new Set(leg.detouredAround)].map(id => nameForId?.(id) || id)
  const zh = language === 'zh'
  const label = zh ? '绕行估算' : 'Estimated detour'
  if (!names.length) return label
  return zh ? `${label} · 避让空域：${names.join('、')}` : `${label} · Airspace avoided: ${names.join(', ')}`
}
