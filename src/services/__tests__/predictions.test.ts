import { historyPoints, yesToken } from '../../../scripts/market-history'
import { expect, test, vi } from 'vitest'
import { collectFeed, predictionStore, fromKalshi, fromPoly, parsePolySearch } from '../../../scripts/prediction-api'
import {
  conditionLabel,
  dailyLabel,
  previewQuotes,
  sameWeeklyCondition,
  dailyTrend,
  groupQuotes,
  marketPathMatches,
  matchTopic,
  midpoint,
} from '../predictions'
import type { OntologyGraph, ReferenceLane } from '../../types'

const now = new Date('2026-12-29T08:00:00Z')
const kalshi = {
  ticker: 'KXHORMUZWEEKLY-27JAN03-T17',
  status: 'active',
  title: 'Above 17?',
  yes_sub_title: 'Above 17',
  rules_primary: 'above 17 from Dec 28, 2026 to Jan 3, 2027',
  yes_bid_dollars: '0.55',
  yes_ask_dollars: '0.59',
  volume_24h_fp: '0.00',
  close_time: '2027-01-05T14:00:00Z',
}
const poly = {
  slug: 'ship-traffic-through-the-strait-of-hormuz-week-of-december-28',
  closed: false,
  markets: [
    {
      id: '1',
      closed: false,
      acceptingOrders: true,
      question: '18+?',
      description: 'from December 28, 2026 to January 3, 2027',
      groupItemTitle: '18+',
      bestBid: 0.54,
      bestAsk: 0.59,
      endDate: '2027-01-04T05:00:00Z',
    },
  ],
}

test('groups identical weeks across platforms, preserving distinct rules and volume availability', () => {
  const [a] = fromPoly([poly], now)
  const [b] = fromKalshi('KXHORMUZWEEKLY', [kalshi], now)
  expect(groupQuotes([a, b, { ...a, window: 'next' }]).map((g) => g.list.length)).toEqual([2, 1])
  expect(a.condition).toBe('≥18 次')
  expect(b.condition).toBe('＞17 次')
  expect(a.volume).toBeNull()
  expect(b.volume).toBe(0)
  expect(midpoint(a)).toBeCloseTo(0.565)
  expect(midpoint({ ...a, bid: 0 })).toBeNull()
})
test('excludes pending settlement and unrelated searches', () => {
  expect(fromPoly([{ ...poly, slug: 'unrelated' }], now)).toEqual([])
  expect(
    fromKalshi('KXHORMUZWEEKLY', [{ ...kalshi, rules_primary: 'above 17 from Dec 21, 2026 to Dec 27, 2026' }], now),
  ).toEqual([])
  expect(fromKalshi('KXHORMUZZERO', [{ ...kalshi, rules_primary: 'before December 22, 2026' }], now)).toEqual([])
})
test('matches current graph aliases, edges and only the exposed route variant', () => {
  const graph = {
    nodes: [{ id: 'custom', name: { zh: '苏伊士运河', en: '' }, anchors: ['chokepoint:custom'] }],
    edges: [{ source: 'custom', target: 'other', lanes: ['B'] }],
  } as OntologyGraph
  const lanes = ['A', 'B'].map((id) => ({
    id,
    modes: { sea: { paths: id === 'A' ? [{ id: 'via', anchors: ['chokepoint:custom'] }] : [], anchor_exposure: {} } },
  })) as ReferenceLane[]
  const { nodes, links } = matchTopic('suez', graph, lanes, {})
  expect(nodes).toHaveLength(1)
  expect(links.map((l) => l.id)).toEqual(['A', 'B'])
  expect(marketPathMatches(links[0], { catalogPathId: 'via' })).toBe(true)
  expect(marketPathMatches(links[0], { catalogPathId: 'other' })).toBe(false)
  expect(matchTopic('suez', null, lanes, {}).links).toEqual([])
})
test('does not infer Iran transit from regional airspace', () => {
  const lanes = [
    {
      id: 'A',
      origin: 'start',
      destination: 'end',
      modes: { air: { confidence: 'high', paths: [], anchor_exposure: { 'airspace:middle-east': 'must' } } },
    },
  ] as ReferenceLane[]
  expect(matchTopic('iran', null, lanes, {}).links).toEqual([])
})

test('selects the actual Yes token even if outcomes are reversed', () => {
  expect(yesToken('["No","Yes"]', '["123","456"]')).toBe('456')
  expect(yesToken('["A","B"]', '["123","456"]')).toBeUndefined()
  expect(yesToken('invalid')).toBeUndefined()
})
test('keeps only valid Polymarket prices in the seven day window without filling gaps', () => {
  const data = [
    { timestamp: 800000, price: 0.7 },
    { timestamp: 700000, price: 0.45 },
    { timestamp: 1, price: 0.1 },
    { timestamp: 770000, price: 1.2 },
    { timestamp: 900001, price: 0.6 },
  ]
  expect(historyPoints('Polymarket', { data }, 900000)).toEqual([
    { time: 700000, value: 0.45 },
    { time: 800000, value: 0.7 },
  ])
})
test('uses valid two-sided Kalshi hour closes only', () => {
  const candlesticks = [
    { end_period_ts: 3600, yes_bid: { close_dollars: '0.45' }, yes_ask: { close_dollars: '0.55' } },
    { end_period_ts: 7200, yes_bid: { close_dollars: '0.42' } },
    { end_period_ts: 10800, yes_bid: { close_dollars: '0.54' }, yes_ask: { close_dollars: '0.43' } },
    { end_period_ts: 14400, yes_bid: { close_dollars: '0' }, yes_ask: { close_dollars: '0.54' } },
  ]
  expect(historyPoints('Kalshi', { candlesticks }, 15000)).toEqual([{ time: 3600, value: 0.5 }])
})

test('card change compares matching hourly records across midnight, in percentage points', () => {
  const end = Date.parse('2026-12-29T00:00:00Z') / 1000
  const points = [
    { time: end - 90000, value: 0.12 },
    { time: end - 86400, value: 0.53 },
    { time: end, value: 0.505 },
    { time: end + 500, value: 0.8 },
  ]
  const trend = dailyTrend({ end: end + 600, points })
  expect(trend.change).toBe(-2.5)
  expect(trend.points).toEqual(points.slice(1, 3))
})

test('card change distinguishes flat prices from incomplete or stale history', () => {
  const end = 172800
  const start = { time: end - 86400, value: 0.4 }
  const last = { time: end, value: 0.4 }
  expect(dailyTrend({ end, points: [start, last] }).change).toBe(0)
  expect(dailyTrend({ end, points: [start, { ...last, value: 0.435 }] }).change).toBe(3.5)
  expect(dailyTrend({ end, points: [last] }).change).toBeNull()
  expect(dailyTrend({ end, points: [start] }).change).toBeNull()
  expect(dailyTrend({ end, points: [] }).change).toBeNull()
})

test('pairs equivalent weekly PortWatch thresholds before optimizing price distance', () => {
  const a = { ...fromPoly([poly], now)[0], rule: 'IMF PortWatch transit calls at least 18' }
  const b = {
    ...fromKalshi('KXHORMUZWEEKLY', [kalshi], now)[0],
    rule: 'IMF PortWatch transit calls above 17 from Dec 28',
  }
  const other = {
    ...b,
    id: 'other',
    bid: 0.49,
    ask: 0.51,
    rule: 'IMF PortWatch transit calls above 18 from Dec 28',
    condition: '＞18 次',
  }
  expect(previewQuotes([a, b, other])).toEqual([a, b])
  expect(conditionLabel(b)).toBe('≥18 次')
  expect(sameWeeklyCondition(a, other)).toBe(false)
  expect(sameWeeklyCondition(a, { ...b, window: 'other' })).toBe(false)
  expect(sameWeeklyCondition(a, { ...b, rule: 'other' })).toBe(false)
  expect(previewQuotes([a, other])).toEqual([a, other])
})
test('uses the actual chokepoint independently of a multi-anchor news event or missing graph node', async () => {
  const { anchors, lanes } = await import('../scenarioCatalog')
  const { fixtureCatalog } = await import('./simulationFixture')
  expect(matchTopic('suez', fixtureCatalog.ontology, lanes, anchors).anchor?.id).toBe('chokepoint:suez-canal')
  expect(matchTopic('malacca', null, lanes, anchors).anchor?.id).toBe('chokepoint:strait-of-malacca')
})
test('resolves geographic code aliases and counts a multimodal lane once', () => {
  const anchor = {
    id: 'custom',
    kind: 'chokepoint',
    name: { zh: '自定义', en: 'other' },
    lon: 32,
    lat: 30,
    region: null,
    codes: { mrgid: 4277 },
  }
  const route = { confidence: 'high', anchor_exposure: { custom: 'alt_only' as const }, paths: [] }
  const lane = { id: 'x', origin: 'a', destination: 'b', modes: { 'sea-air': route, 'sea-land': route } }
  const m = matchTopic('suez', null, [lane], { custom: anchor })
  expect(m.anchor).toEqual(anchor)
  expect(m.links.map((l) => l.mode)).toEqual(['sea-air', 'sea-land'])
  expect(m.rows).toEqual([{ id: 'x', label: '仅备选', entries: m.links }])
  expect(marketPathMatches(m.links[0], { routeRole: 'primary' })).toBe(false)
})
test('one failed query leaves other real-source adapter results available', async () => {
  const feed = await collectFeed(async (url) => {
    if (url.includes('q=Suez')) throw Error()
    return {
      ok: true,
      status: 200,
      body: null,
      json: async () => ({
        events: url.includes('q=Hormuz') ? [poly] : [],
        markets: url.includes('KXHORMUZWEEKLY') ? [kalshi] : [],
      }),
    }
  }, now)
  expect(feed.errors).toEqual(['Polymarket · Suez'])
  expect(feed.quotes.map((q) => q.platform).sort()).toEqual(['Kalshi', 'Polymarket'])
})
test('history lookup stays independent of feed expiry, coalescing, partial refresh and retry', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(now)
    const [q] = fromPoly([poly], now)
    const collect = vi.fn(async () => ({ fetchedAt: new Date().toISOString(), quotes: [q], errors: [] as string[] }))
    const store = predictionStore(collect)
    expect(store.find(q.platform, q.id)).toBeUndefined()
    await Promise.all([store.feed(), store.feed()])
    vi.advanceTimersByTime(61000)
    expect(store.find(q.platform, q.id)).toBe(q)
    expect(collect).toHaveBeenCalledTimes(1)
    collect.mockResolvedValueOnce({ fetchedAt: new Date().toISOString(), quotes: [], errors: ['failed'] })
    await store.feed()
    expect(store.find(q.platform, q.id)).toBe(q)
    await store.feed()
    expect(collect).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(16000)
    await store.feed()
    expect(collect).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(901000)
    expect(store.find(q.platform, q.id)).toBeUndefined()
  } finally {
    vi.useRealTimers()
  }
})
test('uses the same complete hours for the card and detail change', () => {
  const data = {
    end: 87000,
    points: [
      { time: 0, value: 0.4 },
      { time: 86400, value: 0.44 },
      { time: 86500, value: 0.6 },
    ],
  }
  expect(dailyLabel(data)).toBe('+4 pp')
  expect(dailyLabel({ ...data, points: data.points.slice(1) })).toBe('不足 24h')
})

test('classifies expanded maritime, energy and ceasefire black-swan contracts', () => {
  const mk = (slug: string, id: string, groupItemTitle = 'January 31, 2027') => ({
    slug,
    closed: false,
    markets: [
      {
        id,
        closed: false,
        acceptingOrders: true,
        question: slug + '?',
        description: 'from December 28, 2026 to January 3, 2027',
        groupItemTitle,
        bestBid: 0.4,
        bestAsk: 0.45,
        volume24hr: 1200,
        endDate: '2027-02-01T04:59:00Z',
      },
    ],
  })
  const parsed = fromPoly(
    [
      mk('ship-traffic-through-the-panama-canal-week-of-december-28', 'p1', '180+'),
      mk('houthis-successfully-target-shipping-by-20261229', 'p2'),
      mk('us-announces-end-of-iranian-blockade-by-2027', 'p3'),
      mk('kharg-island-no-longer-under-iranian-control-by-march-31', 'p4'),
      mk('military-action-against-saudi-oil-pipeline-east-west-by-2027', 'p5'),
      mk('us-iran-effective-ceasefire-continues-through-2027', 'p6'),
    ],
    now,
  )
  expect(parsed.map((q) => [q.topic, q.signal])).toEqual([
    ['panama', 'weekly'],
    ['mandeb', 'attack'],
    ['hormuz', 'blockade_end'],
    ['energy', 'kharg'],
    ['energy', 'pipeline'],
    ['ceasefire', 'us_iran'],
  ])
})

test('parsePolySearch selects highest-volume active market per event and sorts descending', () => {
  const items = parsePolySearch(
    [
      {
        slug: 'evt-low',
        title: 'Low Volume Event',
        closed: false,
        markets: [
          {
            id: 'a',
            closed: false,
            acceptingOrders: true,
            question: 'Low?',
            description: '',
            groupItemTitle: 'Jan 31',
            bestBid: 0.2,
            bestAsk: 0.25,
            volume24hr: 100,
            endDate: '2027-02-01T00:00:00Z',
          },
        ],
      },
      {
        slug: 'evt-high',
        title: 'High Volume Event',
        closed: false,
        markets: [
          {
            id: 'b1',
            closed: false,
            acceptingOrders: true,
            question: 'High sub 1?',
            description: '',
            groupItemTitle: 'Jan 31',
            bestBid: 0.5,
            bestAsk: 0.52,
            volume24hr: 500,
            endDate: '2027-02-01T00:00:00Z',
          },
          {
            id: 'b2',
            closed: false,
            acceptingOrders: true,
            question: 'High sub 2?',
            description: '',
            groupItemTitle: 'Mar 31',
            bestBid: 0.7,
            bestAsk: 0.72,
            volume24hr: 8000,
            endDate: '2027-04-01T00:00:00Z',
          },
        ],
      },
    ],
    now,
  )
  expect(items.map((x) => [x.slug, x.id, x.volume24h])).toEqual([
    ['evt-high', 'b2', 8000],
    ['evt-low', 'a', 100],
  ])
})
