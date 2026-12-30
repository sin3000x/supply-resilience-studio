import { signals, topics, type Signal, type Topic } from '../contracts/predictions'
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

const topicAliases: Record<Topic, string[]> = {
  hormuz: ['Strait of Hormuz', '霍尔木兹', '波斯湾', '伊朗', '中东', '海运', '航运', '航道'],
  mandeb: ['Bab-el-Mandeb', '曼德', '红海', 'Red Sea', '亚丁湾', '也门', '胡塞', '中东', '海运', '航运', '航道'],
  suez: ['Suez Canal', '苏伊士', '红海', 'Red Sea', '埃及', '地中海', '中东', '海运', '航运', '航道'],
  malacca: ['Strait of Malacca', '马六甲', '东南亚', '新加坡', '海运', '航运', '航道'],
  panama: ['Panama Canal', '巴拿马', '巴拿马运河', '运河', '海运', '航运', '航道'],
  iran: ['Iranian Airspace', '伊朗', '德黑兰', '领空', '航空', '空运', '中东'],
  saudi: ['Saudi Airspace', '沙特', '沙特阿拉伯', '利雅得', '领空', '航空', '空运', '中东'],
  israel: ['Israeli Airspace', '以色列', '特拉维夫', '领空', '航空', '空运', '中东'],
  energy: ['Kharg Island', 'Saudi Oil Pipeline', 'Crude Oil', '原油', '能源', '油价', '输油管', '哈尔克岛', '中东'],
  ceasefire: ['Ceasefire', '停火', '中东', '地缘', '伊朗', '以色列', '沙特', '胡塞', '也门'],
}

const signalAliases: Record<Signal, string[]> = {
  weekly: ['船舶', '油轮', '通行', '运力', 'traffic', 'transit'],
  zero: ['零通行', '停航', '中断', '封锁', '船舶', '油轮', '通行'],
  normal: ['恢复', '复航', '正常', '通行'],
  closure: ['关闭', '封锁', '中断', '停航'],
  air: ['关闭', '封锁', '领空', '停飞', '航司', '航空', '空运'],
  attack: ['胡塞', '袭船', '遇袭', '袭击', '商船', '红海', 'Houthi', 'shipping'],
  blockade_end: ['解除封锁', '封锁', '复航', '伊朗', 'blockade'],
  toll: ['收费', '通行费', '过路费', '附加费', 'fees'],
  agreement: ['协议', '复航', '通行', 'agreement'],
  kharg: ['哈尔克岛', '失控', '伊朗', '原油', '能源', 'Kharg'],
  pipeline: ['输油管', '东西输油管', '管道', '袭击', '沙特', '原油', 'pipeline'],
  oil_high: ['原油', '油价', '新高', '燃油', '能源', 'crude', 'oil'],
  us_iran: ['美伊', '美国', '伊朗', '停火', 'ceasefire'],
  israel_iran: ['以伊', '以色列', '伊朗', '停火', 'ceasefire'],
  saudi_houthi: ['沙特', '胡塞', '也门', '停火', '红海', 'ceasefire'],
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
      fields: [
        topics[g.topic],
        ...topicAliases[g.topic],
        signals[g.signal],
        ...signalAliases[g.signal],
        ...g.list.map((q) => q.platform),
        ...g.list.map((q) => q.title),
      ].map(normalize),
    })),
  }
}
export type SearchIndex = ReturnType<typeof buildSearchIndex>

export function evaluate(index: SearchIndex, rules: Subscription[]) {
  const events = new Map<string, MatchReason[]>()
  const markets = new Map<string, MatchReason[]>()
  const disabledEvents = new Map<string, MatchReason[]>()
  const excludedEvents = new Map<string, MatchReason[]>()
  const disabledMarkets = new Map<string, MatchReason[]>()
  const excludedMarkets = new Map<string, MatchReason[]>()
  const counts = new Map<string, { events: number; markets: number }>()
  for (const rule of rules) {
    const stats = { events: 0, markets: 0 }
    counts.set(rule.id, stats)
    if (!rule.groups.length || rule.groups.some((g) => !g.length)) continue
    const groups = rule.groups.map((g) => g.map((word) => ({ word, term: normalize(word) })))
    const exclude = rule.exclude.map((word) => ({ word, term: normalize(word) }))
    for (const kind of ['events', 'markets'] as const) {
      const target = kind === 'events' ? events : markets
      const disabledTarget = kind === 'events' ? disabledEvents : disabledMarkets
      const excludedTarget = kind === 'events' ? excludedEvents : excludedMarkets
      for (const { id, fields } of index[kind]) {
        const has = (term: string) => !!term && fields.some((field) => field.includes(term))
        const hits = groups.map((g) => g.filter((x) => has(x.term)))
        if (hits.some((g) => !g.length)) continue
        const excludedHits = exclude.filter((x) => has(x.term))
        if (excludedHits.length) {
          if (rule.enabled) {
            const words = [...new Set(excludedHits.map((x) => x.word))]
            excludedTarget.set(id, [...(excludedTarget.get(id) ?? []), { name: rule.name, words }])
          }
          continue
        }
        stats[kind]++
        const words = [...new Set(hits.flat().map((x) => x.word))]
        if (!rule.enabled) {
          disabledTarget.set(id, [...(disabledTarget.get(id) ?? []), { name: rule.name, words }])
          continue
        }
        target.set(id, [...(target.get(id) ?? []), { name: rule.name, words }])
      }
    }
  }
  return { events, markets, disabledEvents, excludedEvents, disabledMarkets, excludedMarkets, counts }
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
