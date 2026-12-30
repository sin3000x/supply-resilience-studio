import { signals, topics, type Topic } from '../contracts/predictions'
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
  const counts = new Map<string, { events: number; markets: number }>()
  for (const rule of rules) {
    const stats = { events: 0, markets: 0 }
    counts.set(rule.id, stats)
    if (!rule.groups.length || rule.groups.some((g) => !g.length)) continue
    const groups = rule.groups.map((g) => g.map((word) => ({ word, term: normalize(word) })))
    const exclude = rule.exclude.map(normalize)
    for (const kind of ['events', 'markets'] as const) {
      const target = kind === 'events' ? events : markets
      for (const { id, fields } of index[kind]) {
        const has = (term: string) => !!term && fields.some((field) => field.includes(term))
        if (exclude.some(has)) continue
        const hits = groups.map((g) => g.filter((x) => has(x.term)))
        if (hits.some((g) => !g.length)) continue
        stats[kind]++
        if (!rule.enabled) continue
        const words = [...new Set(hits.flat().map((x) => x.word))]
        target.set(id, [...(target.get(id) ?? []), { name: rule.name, words }])
      }
    }
  }
  return { events, markets, counts }
}

export function expression(rule: Subscription) {
  const included = rule.groups
    .map((g) => (g.length > 1 ? '（' + g.join(' 或 ') + '）' : g[0] || '…'))
    .join(' 且 ')
  return included + (rule.exclude.length ? '，排除 ' + rule.exclude.join('、') : '')
}
