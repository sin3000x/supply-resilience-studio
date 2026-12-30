import { expect, test } from 'vitest'
import { buildSearchIndex, evaluate, expression, type Subscription } from '../keywordFilter'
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
