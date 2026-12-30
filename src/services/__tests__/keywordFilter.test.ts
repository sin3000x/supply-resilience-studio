import { expect, test } from 'vitest'
import defaultSubscriptions from '../../../data/mock/risk/subscriptions.json'
import {
  buildSearchIndex,
  CRITICAL_FALLBACK_REASON,
  evaluate,
  expression,
  resolveMatchedEvents,
  type Subscription,
} from '../keywordFilter'
import type { RiskEvent } from '../../types'
import { groupQuotes } from '../predictions'
import type { Quote } from '../../contracts/predictions'

const rule: Subscription = {
  id: 'a',
  name: '中东冲突',
  enabled: true,
  groups: [
    ['中东', '伊朗'],
    ['战争', '空袭'],
  ],
  exclude: ['演习'],
}
const items = ['中东战争', '伊朗发生空袭', '伊朗战争演习', '中东', '战争'].map((text, i) => ({
  id: String(i),
  fields: [text],
}))
const index = { events: items, markets: items }
test('uses OR within groups, AND across groups and per-rule exclusions on both feeds', () => {
  const result = evaluate(index, [rule])
  expect(expression(rule)).toBe('（中东 或 伊朗） 且 （战争 或 空袭），排除 演习')
  expect(result.counts.get('a')).toEqual({ events: 2, markets: 2 })
  for (const matches of [result.events, result.markets]) {
    expect([...matches.keys()]).toEqual(['0', '1'])
    expect(matches.get('1')).toEqual([{ name: '中东冲突', words: ['伊朗', '空袭'] }])
  }
})
test('unions enabled rules without losing reasons or hiding disabled previews', () => {
  const other = { ...rule, name: '伊朗动态', id: 'b', groups: [['伊朗']], exclude: [] }
  const result = evaluate(index, [rule, other])
  expect(result.events.size).toBe(3)
  expect(result.markets.get('1')).toHaveLength(2)
  expect(result.events.get('2')).toEqual([{ name: '伊朗动态', words: ['伊朗'] }])
  const disabled = evaluate(index, [
    { ...rule, enabled: false },
    { ...other, groups: [[]] },
  ])
  expect(disabled.events.size).toBe(0)
  expect(disabled.counts.get('a')?.events).toBe(2)
  expect(disabled.disabledEvents.get('0')).toEqual([{ name: '中东冲突', words: ['中东', '战争'] }])
  expect(disabled.disabledEvents.get('1')).toEqual([{ name: '中东冲突', words: ['伊朗', '空袭'] }])
  expect(result.excludedEvents.get('2')).toEqual([{ name: '中东冲突', words: ['演习'] }])
})
test('counts grouped contracts once and searches topic, signal and title', () => {
  const quote: Quote = {
    topic: 'mandeb',
    signal: 'closure',
    platform: 'Kalshi',
    id: '1',
    window: '',
    condition: '',
    title: 'Shipping traffic',
    rule: '',
    url: '',
    bid: null,
    ask: null,
    volume: null,
  }
  const groups = groupQuotes([quote, { ...quote, id: '2' }])
  const result = evaluate(buildSearchIndex([], groups, []), [
    { ...rule, groups: [['曼德海峡', 'BAB EL MANDEB'], ['关闭'], ['traffic']] },
  ])
  expect(result.counts.get('a')?.markets).toBe(1)
  expect(result.markets.get(groups[0].key)?.[0].words).toEqual([
    '曼德海峡',
    'BAB EL MANDEB',
    '关闭',
    'traffic',
  ])
})

test('default subscriptions cover critical Middle East and Africa disruption events', () => {
  const titles = [
    '阿联酋领空部分关闭',
    '拦截碎片引燃杰贝阿里泊位',
    '万海等船司限制或暂停海湾业务',
    '中国航司停飞后小幅复航',
    '阿联酋航空货运先清积压',
    'CEVA 启用替代口岸和土耳其陆路',
    '达飞约一周后恢复订舱',
    '塞拉莱港两度遇袭停摆',
    '中国到中东运费大涨',
    '阿布扎比恢复有限货机',
    '科威特机场停运约八周后分阶段恢复',
    '海峡中断拖累杰贝阿里',
    '东岸两港排队一周以上',
    '德班码头靠泊延误 6-15 天',
    '利雅得机场仍限量运行',
    '马士基改变部分货物终点港',
  ]
  const feed = {
    events: titles.map((text, i) => ({ id: String(i), fields: [text.toLowerCase()] })),
    markets: [],
  }
  const result = evaluate(feed, defaultSubscriptions as Subscription[])
  const missed = titles.filter((_, i) => !result.events.has(String(i)))
  expect(missed).toEqual([])
})

test('resolveMatchedEvents includes unmatched critical events only when includeCritical is enabled', () => {
  const sample = [
    { id: 'crit-miss', score: 90, direction: 'negative' },
    { id: 'crit-pos', score: 92, direction: 'positive' },
    { id: 'high-miss', score: 80, direction: 'negative' },
    { id: 'hit', score: 70, direction: 'negative' },
  ] as RiskEvent[]
  const evalResult = {
    events: new Map([['hit', [{ name: '规则A', words: ['红海'] }]]]),
    markets: new Map(),
    disabledEvents: new Map(),
    excludedEvents: new Map(),
    counts: new Map(),
  }
  const withCritical = resolveMatchedEvents(sample, evalResult, true)
  expect(withCritical.matchedEvents.map((e) => e.id)).toEqual(['crit-miss', 'hit'])
  expect(withCritical.unmatchedEvents.map((e) => e.id)).toEqual(['crit-pos', 'high-miss'])
  expect(withCritical.criticalFallbackCount).toBe(1)
  expect(withCritical.reasonsByEvent.get('crit-miss')).toEqual([CRITICAL_FALLBACK_REASON])

  const strict = resolveMatchedEvents(sample, evalResult, false)
  expect(strict.matchedEvents.map((e) => e.id)).toEqual(['hit'])
  expect(strict.unmatchedEvents.map((e) => e.id)).toEqual(['crit-miss', 'crit-pos', 'high-miss'])
  expect(strict.criticalFallbackCount).toBe(0)
})
