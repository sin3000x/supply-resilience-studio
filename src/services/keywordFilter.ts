import { signals, topics, type Topic } from '../contracts/predictions'
import { isCriticalEvent } from './scenarioCatalog'
import type { RiskEvent, WatchlistKeyword } from '../types'
import type { groupQuotes } from './predictions'

export type MarketGroup = ReturnType<typeof groupQuotes>[number]
export interface Subscription {
  id: string
  name: string
  enabled: boolean
  groups: string[][]
  exclude: string[]
}
export interface MatchReason {
  name: string
  words: string[]
}

const englishTopics: Record<Topic, string> = {
  hormuz: 'Strait of Hormuz',
  mandeb: 'Bab-el-Mandeb',
  suez: 'Suez Canal',
  malacca: 'Strait of Malacca',
  iran: 'Iranian Airspace',
  saudi: 'Saudi Airspace',
  israel: 'Israeli Airspace',
}
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[-\s]+/g, ' ')
    .trim()

export function buildSearchIndex(events: RiskEvent[], markets: MarketGroup[], words: WatchlistKeyword[]) {
  // Preserve the feed's curated aliases and anchor matches alongside literal search.
  const labels = new Map<string, string[]>()
  for (const word of words) {
    for (const id of word.eventIds) {
      const list = labels.get(id) ?? []
      list.push(...Object.values(word.label))
      labels.set(id, list)
    }
  }
  return {
    events: events.map((e) => ({
      id: e.id,
      fields: [
        ...Object.values(e.title),
        ...Object.values(e.summary),
        ...e.evidence.map((x) => x.headline),
        ...(labels.get(e.id) ?? []),
      ].map(normalize),
    })),
    markets: markets.map((g) => ({
      id: g.key,
      fields: [topics[g.topic], englishTopics[g.topic], signals[g.signal], ...g.list.map((q) => q.title)].map(
        normalize,
      ),
    })),
  }
}
export type SearchIndex = ReturnType<typeof buildSearchIndex>

export function evaluate(index: SearchIndex, rules: Subscription[]) {
  const events = new Map<string, MatchReason[]>()
  const markets = new Map<string, MatchReason[]>()
  const disabledEvents = new Map<string, MatchReason[]>()
  const excludedEvents = new Map<string, MatchReason[]>()
  const counts = new Map<string, { events: number; markets: number }>()
  for (const rule of rules) {
    const stats = { events: 0, markets: 0 }
    counts.set(rule.id, stats)
    if (!rule.groups.length || rule.groups.some((g) => !g.length)) continue
    const groups = rule.groups.map((g) => g.map((word) => ({ word, term: normalize(word) })))
    const exclude = rule.exclude.map((word) => ({ word, term: normalize(word) }))
    for (const kind of ['events', 'markets'] as const) {
      const target = kind === 'events' ? events : markets
      for (const { id, fields } of index[kind]) {
        const has = (term: string) => !!term && fields.some((field) => field.includes(term))
        const hits = groups.map((g) => g.filter((x) => has(x.term)))
        if (hits.some((g) => !g.length)) continue
        const excludedHits = exclude.filter((x) => has(x.term))
        if (excludedHits.length) {
          if (rule.enabled && kind === 'events') {
            const words = [...new Set(excludedHits.map((x) => x.word))]
            excludedEvents.set(id, [...(excludedEvents.get(id) ?? []), { name: rule.name, words }])
          }
          continue
        }
        stats[kind]++
        const words = [...new Set(hits.flat().map((x) => x.word))]
        if (!rule.enabled) {
          if (kind === 'events') {
            disabledEvents.set(id, [...(disabledEvents.get(id) ?? []), { name: rule.name, words }])
          }
          continue
        }
        target.set(id, [...(target.get(id) ?? []), { name: rule.name, words }])
      }
    }
  }
  return { events, markets, disabledEvents, excludedEvents, counts }
}

export const CRITICAL_FALLBACK_REASON: MatchReason = {
  name: '危急默认纳入',
  words: ['危急事件 ≥85'],
}

export function resolveMatchedEvents(
  events: RiskEvent[],
  result: ReturnType<typeof evaluate>,
  includeCritical: boolean,
) {
  const matchedEvents: RiskEvent[] = []
  const unmatchedEvents: RiskEvent[] = []
  const reasonsByEvent = new Map<string, MatchReason[]>()
  let criticalFallbackCount = 0
  for (const event of events) {
    const ruleReasons = result.events.get(event.id)
    if (ruleReasons?.length) {
      matchedEvents.push(event)
      reasonsByEvent.set(event.id, ruleReasons)
    } else if (includeCritical && isCriticalEvent(event)) {
      matchedEvents.push(event)
      reasonsByEvent.set(event.id, [CRITICAL_FALLBACK_REASON])
      criticalFallbackCount++
    } else {
      unmatchedEvents.push(event)
    }
  }
  return { matchedEvents, unmatchedEvents, reasonsByEvent, criticalFallbackCount }
}

export function expression(rule: Subscription) {
  const included = rule.groups
    .map((g) => (g.length > 1 ? '（' + g.join(' 或 ') + '）' : g[0] || '…'))
    .join(' 且 ')
  return included + (rule.exclude.length ? '，排除 ' + rule.exclude.join('、') : '')
}
