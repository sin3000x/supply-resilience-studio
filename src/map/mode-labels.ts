import type { Language } from '../types'
import type { RouteMode } from './types'

export function modeTitle(mode: RouteMode, lang: Language) {
  const zh = {sea:'海运',air:'空运',rail:'铁路',road:'公路','sea-air':'海空联运','sea-land':'海陆联运',local:'本地接驳'}
  const en = {sea:'Ocean',air:'Air',rail:'Rail',road:'Road','sea-air':'Sea–air','sea-land':'Sea–land',local:'Local'}
  return (lang === 'zh' ? zh : en)[mode]
}
