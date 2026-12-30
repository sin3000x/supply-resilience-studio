import { historyLoader, yesToken } from './market-history'
import { EnvHttpProxyAgent, fetch } from 'undici'
import type { Plugin, Connect } from 'vite'
import type {
  MarketSearchResponse,
  MarketSearchResult,
  PredictionFeed,
  Quote,
  Topic,
  Signal,
} from '../src/contracts/predictions'

const searches = [
  'Hormuz',
  'Bab el Mandeb',
  'Suez',
  'Malacca',
  'Panama Canal',
  'airspace',
  'Houthi',
  'Kharg',
  'East-West',
  'ceasefire',
  'Crude Oil',
]
const series: Record<string, [Topic, Signal]> = {
  KXHORMUZWEEKLY: ['hormuz', 'weekly'],
  KXBABELMANDEBWEEKLY: ['mandeb', 'weekly'],
  KXSUEZWEEKLY: ['suez', 'weekly'],
  KXMALACCAWEEKLY: ['malacca', 'weekly'],
  KXHORMUZZERO: ['hormuz', 'zero'],
  KXHORMUZNORM: ['hormuz', 'normal'],
}
const kalshi = 'https://external-api-read.kalshi.com/trade-api/v2/markets'
function numeric(v: unknown) {
  return ((typeof v === 'string' && v.trim()) || typeof v === 'number') && Number.isFinite(Number(v)) ? Number(v) : null
}
function isoDay(date: string) {
  const time = Date.parse(date + ' UTC')
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : ''
}
function week(rule: string, today: string) {
  const match = rule.match(/from ([A-Za-z]+ \d+, \d{4}) to ([A-Za-z]+ \d+, \d{4})/i)
  if (!match) return
  const start = isoDay(match[1]),
    end = isoDay(match[2])
  if (start && end >= today) return start + ' – ' + end
}
type KalshiMarket = {
  ticker: string
  status: string
  title: string
  rules_primary: string
  yes_sub_title: string
  yes_bid_dollars: string
  yes_ask_dollars: string
  volume_24h_fp: string
  close_time: string
}
export function fromKalshi(key: string, markets: KalshiMarket[], now: Date): Quote[] {
  const [topic, signal] = series[key]
  const today = now.toISOString().slice(0, 10)
  return markets.flatMap((m) => {
    if (m.status !== 'active' || !(Date.parse(m.close_time) > +now)) return []
    const rule = m.rules_primary
    const before = rule.match(/before ([A-Za-z]+ \d+, \d{4})/i)?.[1]
    const until = before && isoDay(before)
    const window = signal === 'weekly' ? week(rule, today) : until && until > today ? until + ' 前' : ''
    if (!window) return []
    const threshold = rule.match(/above (\d+) from/i)?.[1]
    return [
      {
        platform: 'Kalshi',
        topic,
        signal,
        window,
        id: m.ticker,
        title: m.title,
        rule,
        condition: threshold ? '＞' + threshold + ' 次' : window,
        bid: numeric(m.yes_bid_dollars),
        ask: numeric(m.yes_ask_dollars),
        volume: numeric(m.volume_24h_fp),
        url: kalshi + '/' + encodeURIComponent(m.ticker),
      },
    ]
  })
}
type PolyEvent = {
  slug: string
  title?: string
  closed: boolean
  markets: {
    id: string
    closed: boolean
    acceptingOrders: boolean
    outcomes?: string
    clobTokenIds?: string
    question: string
    description: string
    groupItemTitle: string
    bestBid?: number
    bestAsk?: number
    volume24hr?: number
    endDate: string
  }[]
}
function classify(slug: string): [Topic, Signal] | undefined {
  if (slug.startsWith('ship-traffic-through-the-') && slug.includes('-week-of-')) {
    for (const key of ['hormuz', 'mandeb', 'malacca', 'suez', 'panama'] as const)
      if (slug.includes(key)) return [key, 'weekly']
  }
  if (slug.startsWith('0-ships-transit-hormuz-')) return ['hormuz', 'zero']
  if (slug.startsWith('0-ships-transit-bab-el-mandeb-')) return ['mandeb', 'zero']
  if (slug.startsWith('strait-of-hormuz-traffic-returns-to-normal-by')) return ['hormuz', 'normal']
  if (slug.startsWith('bab-el-mandeb-strait-effectively-closed-by')) return ['mandeb', 'closure']
  if (slug.startsWith('houthis-successfully-target-shipping-by')) return ['mandeb', 'attack']
  if (slug.startsWith('us-announces-end-of-iranian-blockade-by')) return ['hormuz', 'blockade_end']
  if (slug.startsWith('iran-charges-hormuz-fees-by')) return ['hormuz', 'toll']
  if (slug.startsWith('us-iran-hormuz-agreement-by')) return ['hormuz', 'agreement']
  if (slug.startsWith('iran-full-airspace-closure-by')) return ['iran', 'air']
  if (slug.startsWith('saudi-airspace-closed-by')) return ['saudi', 'air']
  if (slug.startsWith('israeli-airspace-closed-by')) return ['israel', 'air']
  if (slug.startsWith('kharg-island-no-longer-under-iranian-control-by')) return ['energy', 'kharg']
  if (slug.startsWith('military-action-against-saudi-oil-pipeline-east-west-by')) return ['energy', 'pipeline']
  if (slug.startsWith('crude-oil-all-time-high-by')) return ['energy', 'oil_high']
  if (slug.startsWith('us-iran-effective-ceasefire-continues-through')) return ['ceasefire', 'us_iran']
  if (slug.startsWith('israel-x-iran-ceasefire-continues-through')) return ['ceasefire', 'israel_iran']
  if (slug.startsWith('saudi-houthi-ceasefire-agreement-announced-by')) return ['ceasefire', 'saudi_houthi']
}
export function fromPoly(events: PolyEvent[], now: Date): Quote[] {
  const today = now.toISOString().slice(0, 10)
  return events.flatMap((e) => {
    const match = classify(e.slug)
    if (!match || e.closed) return []
    const [topic, signal] = match
    return e.markets.flatMap((m) => {
      if (m.closed || !m.acceptingOrders || !(Date.parse(m.endDate) > +now)) return []
      const rule = m.description
      const date = m.groupItemTitle || m.question.split(' by ').at(-1)?.replace('?', '') || ''
      const endYear = new Date(Date.parse(m.endDate) - 86400000).getUTCFullYear()
      const window = signal === 'weekly' ? week(rule, today) : isoDay(/\d{4}/.test(date) ? date : date + ', ' + endYear)
      if (!window) return []
      return [
        {
          platform: 'Polymarket',
          id: m.id,
          yesToken: yesToken(m.outcomes, m.clobTokenIds),
          topic,
          signal,
          window,
          title: m.question,
          rule,
          condition: signal === 'weekly' ? m.groupItemTitle.replace(/^(\d+)\+$/, '≥$1 次') : window,
          bid: numeric(m.bestBid),
          ask: numeric(m.bestAsk),
          volume: numeric(m.volume24hr),
          url: 'https://polymarket.com/event/' + encodeURIComponent(e.slug),
        },
      ]
    })
  })
}
export function parsePolySearch(events: PolyEvent[], now: Date): MarketSearchResult[] {
  const seen = new Map<string, MarketSearchResult>()
  for (const e of events) {
    if (e.closed) continue
    const active = (e.markets ?? []).filter(
      (m) => !m.closed && m.acceptingOrders && Date.parse(m.endDate) > +now,
    )
    if (!active.length) continue
    active.sort((a, b) => (numeric(b.volume24hr) ?? -1) - (numeric(a.volume24hr) ?? -1))
    const top = active[0]
    if (seen.has(e.slug)) continue
    seen.set(e.slug, {
      id: top.id,
      slug: e.slug,
      eventTitle: e.title || top.question,
      question: top.question,
      condition: top.groupItemTitle || '',
      endDate: top.endDate?.slice(0, 10) ?? '',
      bid: numeric(top.bestBid),
      ask: numeric(top.bestAsk),
      volume24h: numeric(top.volume24hr),
      url: 'https://polymarket.com/event/' + encodeURIComponent(e.slug),
    })
  }
  return [...seen.values()]
    .sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1))
    .slice(0, 15)
}
export async function searchPolymarket(
  query: string,
  request: (
    url: string,
    signal: AbortSignal,
  ) => Promise<Pick<Awaited<ReturnType<typeof fetch>>, 'ok' | 'status' | 'json' | 'body'>>,
  now = new Date(),
): Promise<MarketSearchResponse> {
  const trimmed = query.trim().slice(0, 80)
  if (!trimmed) return { query: '', fetchedAt: now.toISOString(), items: [] }
  const url =
    'https://gamma-api.polymarket.com/public-search?events_status=active&limit_per_type=25&q=' +
    encodeURIComponent(trimmed)
  const response = await request(url, AbortSignal.timeout(10000))
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('HTTP ' + response.status)
  }
  const data = (await response.json()) as { events?: PolyEvent[] }
  return {
    query: trimmed,
    fetchedAt: now.toISOString(),
    items: parsePolySearch(data.events ?? [], now),
  }
}
export async function collectFeed(
  request: (
    url: string,
    signal: AbortSignal,
  ) => Promise<Pick<Awaited<ReturnType<typeof fetch>>, 'ok' | 'status' | 'json' | 'body'>>,
  now = new Date(),
): Promise<PredictionFeed> {
  const quotes = new Map<string, Quote>()
  const errors: string[] = []
  const deadline = AbortSignal.timeout(28000)
  async function fetchOne(poly: boolean, key: string) {
    const url = poly
      ? 'https://gamma-api.polymarket.com/public-search?events_status=active&limit_per_type=30&q=' +
        encodeURIComponent(key)
      : kalshi + '?limit=1000&status=open&series_ticker=' + key
    try {
      let response = await request(url, AbortSignal.any([deadline, AbortSignal.timeout(8000)]))
      if (response.status === 429) {
        await response.body?.cancel()
        await new Promise((resolve) => setTimeout(resolve, 1500))
        response = await request(url, deadline)
      }
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error(String(response.status))
      }
      const data = (await response.json()) as { events: PolyEvent[]; markets: KalshiMarket[] }
      const list = poly ? fromPoly(data.events, now) : fromKalshi(key, data.markets, now)
      for (const q of list) quotes.set(q.platform + q.id, q)
    } catch (err) {
      const status = err instanceof Error && /^\d{3}$/.test(err.message) ? ' HTTP ' + err.message : ''
      errors.push((poly ? 'Polymarket' : 'Kalshi') + ' · ' + key + status)
    }
  }
  async function batch(poly: boolean, keys: string[], concurrency: number) {
    let cursor = 0
    await Promise.all(
      Array.from({ length: Math.min(concurrency, keys.length) }, async () => {
        while (cursor < keys.length) await fetchOne(poly, keys[cursor++])
      }),
    )
  }
  await Promise.all([batch(true, searches, 3), batch(false, Object.keys(series), 1)])
  return { fetchedAt: now.toISOString(), quotes: [...quotes.values()], errors }
}

// Keep recently advertised IDs available to open cards across partial refreshes.
// History lookup never starts a feed refresh or accepts arbitrary upstream URLs.
export function predictionStore(collect: () => Promise<PredictionFeed>) {
  const contracts = new Map<string, { quote: Quote; expires: number }>()
  let cached: PredictionFeed | undefined
  let pending: Promise<PredictionFeed> | undefined
  function find(platform: string | null, id: string | null) {
    const entry = contracts.get(platform + ':' + id)
    return entry && entry.expires > Date.now() ? entry.quote : undefined
  }
  async function feed() {
    if (cached && Date.now() - Date.parse(cached.fetchedAt) < (cached.errors.length ? 15000 : 60000)) return cached
    pending ??= collect()
      .then((result) => {
        const now = Date.now()
        for (const [key, item] of contracts) if (item.expires <= now) contracts.delete(key)
        for (const quote of result.quotes)
          contracts.set(quote.platform + ':' + quote.id, { quote, expires: now + 900000 })
        cached = result
        return result
      })
      .finally(() => {
        pending = undefined
      })
    return pending
  }
  return { feed, find }
}
export function predictionApi(env: Record<string, string>): Plugin {
  const httpProxy = env.http_proxy || env.HTTP_PROXY
  const dispatcher = new EnvHttpProxyAgent({
    httpProxy,
    httpsProxy: env.https_proxy || env.HTTPS_PROXY || httpProxy,
    noProxy: env.no_proxy || env.NO_PROXY,
  })
  const history = historyLoader(dispatcher)
  const store = predictionStore(() => collectFeed((url, signal) => fetch(url, { dispatcher, signal })))
  const searchCache = new Map<string, { data: MarketSearchResponse; expires: number }>()
  const serve: Connect.NextHandleFunction = async (req, res, next) => {
    if (req.method !== 'GET' || !req.url?.startsWith('/api/prediction-markets')) return next()
    const url = new URL(req.url, 'http://localhost')
    const isHistory = url.pathname === '/api/prediction-markets/history'
    const isSearch = url.pathname === '/api/prediction-markets/search'
    if (!isHistory && !isSearch && url.pathname !== '/api/prediction-markets') return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    try {
      if (isSearch) {
        const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80)
        if (!q) {
          res.end(JSON.stringify({ query: '', fetchedAt: new Date().toISOString(), items: [] }))
          return
        }
        const cacheKey = q.toLowerCase()
        const hit = searchCache.get(cacheKey)
        if (hit && hit.expires > Date.now()) {
          res.end(JSON.stringify(hit.data))
          return
        }
        const data = await searchPolymarket(q, (target, signal) => fetch(target, { dispatcher, signal }))
        if (searchCache.size > 50) searchCache.clear()
        searchCache.set(cacheKey, { data, expires: Date.now() + 30000 })
        res.end(JSON.stringify(data))
        return
      }
      if (isHistory) {
        const q = store.find(url.searchParams.get('platform'), url.searchParams.get('id'))
        if (!q || (q.platform === 'Polymarket' && !q.yesToken)) {
          res.statusCode = 404
          res.end('{}')
          return
        }
        res.end(JSON.stringify(await history(q)))
        return
      }
      res.end(JSON.stringify(await store.feed()))
    } catch {
      res.statusCode = 502
      res.end('{}')
    }
  }
  return {
    name: 'prediction-markets',
    configureServer(server) {
      server.middlewares.use(serve)
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve)
    },
  }
}
