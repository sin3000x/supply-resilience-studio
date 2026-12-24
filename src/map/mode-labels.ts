import type { Language } from '../types'
import type { Route, RouteMode } from './types'

const labels: Record<string, [string, string]> = {
  sea: ['海运', 'Ocean'], air: ['空运', 'Air'], rail: ['铁路', 'Rail'], road: ['公路', 'Road'],
  'sea-air': ['海空联运', 'Sea–air'], 'sea-land': ['海陆联运', 'Sea–land'],
  land: ['陆运', 'Land'], local: ['本地接驳', 'Local'],
}

export function modeTitle(mode: RouteMode | 'land', lang: Language) {
  const index = lang === 'zh' ? 0 : 1
  return labels[mode]?.[index] ?? mode.split('-').map(part => labels[part]?.[index] ?? part).join(' → ')
}

export function routeModeTitle(route: Pick<Route<RouteMode>, 'mode' | 'modeLabel' | 'segments'>, lang: Language) {
  if (!route.segments?.length) return modeTitle(route.mode, lang)
  if (lang === 'zh' && route.modeLabel) return route.modeLabel.replaceAll('+', ' → ')
  return route.segments.map(segment => modeTitle(segment.mode, lang)).join(' → ')
}
