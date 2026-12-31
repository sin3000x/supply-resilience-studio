import type { Language } from '../types'
import type { Route, RouteMode } from './types'

const labels: Record<string, [string, string]> = {
  sea: ['海运', 'Ocean'], air: ['空运', 'Air'], rail: ['铁路', 'Rail'], road: ['公路', 'Road'],
  'air-sea': ['空海陆联运', 'Air–sea–road'], 'rail-sea': ['铁海陆联运', 'Rail–sea–road'],
  'sea-air': ['海空联运', 'Sea–air'], 'sea-land': ['海陆联运', 'Sea–land'],
  land: ['陆运', 'Land'], local: ['本地接驳', 'Local'],
}

export function modeTitle(mode: RouteMode | 'land', lang: Language) {
  const index = lang === 'zh' ? 0 : 1
  return labels[mode]?.[index] ?? mode.split('-').map(part => labels[part]?.[index] ?? part).join(' → ')
}

type ChainInput = Pick<Route<RouteMode>, 'mode' | 'modeLabel' | 'segments' | 'gatewayChain' | 'gatewayPath'> &
  { legs?: Pick<Route['legs'][number], 'mode' | 'from' | 'to'>[] }

export function trunkModes(legs: { mode: RouteMode }[]) {
  return legs.map(leg => leg.mode)
    .filter(mode => mode !== 'road' && mode !== 'local')
    .filter((mode, i, all) => mode !== all[i - 1])
}

export function transportChain(route: ChainInput) {
  const legs = route.legs ?? []
  const steps = (legs.length ? legs : route.segments ?? [])
    .map(leg => leg.mode).filter((mode, i, all) => mode !== all[i - 1])
  // Group by actual trunk modes. A named stop or road access does not change the chain.
  const chain = trunkModes(route.segments?.length ? route.segments : legs).join('-')
  const key = route.gatewayChain ?? ((chain || steps[0] || route.mode) as RouteMode)
  const path = route.gatewayPath?.length ? route.gatewayPath : legs.flatMap(leg => [leg.from, leg.to])
  const stops = path.map(id => id.split(':').at(-1)!).filter((id, i, all) => id !== all[i - 1])
  return { key, steps, stops }
}

export function routeModeTitle(route: ChainInput, lang: Language) {
  if (route.gatewayChain || !route.segments?.length) return modeTitle(transportChain(route).key, lang)
  if (lang === 'zh' && route.modeLabel) return route.modeLabel.replaceAll('+', ' → ')
  return route.segments.map(segment => modeTitle(segment.mode, lang)).join(' → ')
}
