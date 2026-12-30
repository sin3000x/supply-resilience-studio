import type { Anchor, Mode, OntologyGraph, ReferenceLane } from '../types'
import type { MarketHistory, Quote, Topic } from '../contracts/predictions'
import { topics } from '../contracts/predictions'

const names: Record<Topic, RegExp> = {
  hormuz: /霍尔木兹|霍爾木茲|\bhormuz\b/i,
  mandeb: /曼德海峡|曼德海峽|\bmandeb\b/i,
  suez: /苏伊士运河|蘇伊士運河|\bsuez canal\b/i,
  malacca: /马六甲|麻六甲|\bmalacca\b/i,
  panama: /巴拿马运河|巴拿馬運河|\bpanama canal\b/i,
  iran: /伊朗空域|iran(?:ian)? airspace|tehran fir|airspace (iran|ir)\b/i,
  saudi: /沙特空域|沙特阿拉伯空域|saudi(?: arabian?)? airspace|airspace (saudi|sa)\b/i,
  israel: /以色列空域|israeli? airspace|airspace (israel|il)\b/i,
  energy: /哈尔克岛|东西输油管|原油|\bkharg\b|\beast-west pipeline\b/i,
  ceasefire: /中东地缘停火|\bceasefire\b/i,
}
// Catalog identifiers and Marine Regions IDs are stable across graph imports.
const locations: Record<Topic, [string, number?]> = {
  hormuz: ['chokepoint:strait-of-hormuz', 22705],
  mandeb: ['chokepoint:bab-el-mandeb', 9080],
  suez: ['chokepoint:suez-canal', 4277],
  malacca: ['chokepoint:strait-of-malacca', 4275],
  panama: ['chokepoint:panama-canal', 4282],
  iran: ['airspace:iran'],
  saudi: ['airspace:saudi-arabia'],
  israel: ['airspace:israel'],
  energy: ['region:middle-east-energy'],
  ceasefire: ['region:middle-east-ceasefire'],
}

export function matchTopic(
  topic: Topic,
  graph: OntologyGraph | null,
  lanes: ReferenceLane[],
  anchors: Record<string, Anchor>,
) {
  const [canonical, mrgid] = locations[topic]
  const kind = canonical.split(':')[0]
  const mode = kind === 'airspace' ? 'air' : 'sea'
  const matches = (value: string) => names[topic].test(value.replace(/[-_:]+/g, ' '))
  const sameCode = (code: unknown) => mrgid !== undefined && Number(code) === mrgid
  const ids = new Set([canonical])
  for (const a of Object.values(anchors)) {
    if (a.kind === kind && (sameCode(a.codes.mrgid) || matches(a.id + ' ' + a.name.zh + ' ' + a.name.en))) ids.add(a.id)
  }
  const hit = (id: string) => ids.has(id) || (id.startsWith(kind + ':') && matches(id))
  const nodes =
    graph?.nodes.filter(
      (n) => n.anchors.some(hit) || sameCode(n.props?.mrgid) || matches(n.name.zh + ' ' + n.name.en),
    ) ?? []
  for (const node of nodes) {
    const candidates = node.anchors.filter((id) => id.startsWith(kind + ':') && id !== 'airspace:middle-east')
    if (
      candidates.length === 1 &&
      !anchors[candidates[0]] &&
      !Object.values(locations).some(([id]) => id === candidates[0])
    )
      ids.add(candidates[0])
  }
  const anchor = Array.from(ids, (id) => anchors[id]).find((a) => a && a.lon !== null && a.lat !== null)
  const nodeIds = new Set(nodes.map((n) => n.id))
  const related = new Set(
    graph?.edges.filter((e) => nodeIds.has(e.source) || nodeIds.has(e.target)).flatMap((e) => e.lanes),
  )
  const links = lanes.flatMap((lane) =>
    Object.entries(lane.modes).flatMap(([key, route]) => {
      if (!route) return []
      const exposure = Object.entries(route.anchor_exposure).find(([id]) => hit(id))?.[1]
      const paths = route.paths.filter((path) => path.anchors.some(hit))
      // For combined modes require explicit path/anchor evidence; an edge alone has no leg information.
      if (!exposure && !paths.length && !(key === mode && related.has(lane.id))) return []
      const label = exposure
        ? { must: '必经', main: '主路径', shared: '共享', alt_only: '仅备选' }[exposure]
        : paths.length
          ? paths.every((p) => p.role && p.role !== 'primary')
            ? '仅备选'
            : '路径关联'
          : '图谱关联'
      return [{ id: lane.id, mode: key as Mode, label, paths: paths.map((p) => p.id), exposure }]
    }),
  )
  const byLane = new Map<string, typeof links>()
  for (const link of links) {
    const entries = byLane.get(link.id) ?? []
    entries.push(link)
    byLane.set(link.id, entries)
  }
  const rows = Array.from(byLane, ([id, entries]) => ({
    id,
    entries,
    label: entries.every((e) => e.label === entries[0].label) ? entries[0].label : '多种路径',
  }))
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.label, (counts.get(row.label) ?? 0) + 1)
  const breakdown = Array.from(counts, ([label, count]) => [label, count] as const)
    .sort((a, b) => b[1] - a[1])
    .map(([label, count]) => label + ' ' + count)
    .join(' · ')
  return { nodes, links, rows, breakdown, anchor }
}
export function midpoint(q: Quote) {
  return q.bid !== null && q.ask !== null && q.bid > 0 && q.ask < 1 && q.bid <= q.ask ? (q.bid + q.ask) / 2 : null
}
export function groupQuotes(quotes: Quote[]) {
  const groups = new Map<string, Quote[]>()
  for (const q of quotes) {
    const key = [q.topic, q.signal, q.signal === 'weekly' ? q.window : ''].join('/')
    const list = groups.get(key) ?? []
    list.push(q)
    groups.set(key, list)
  }
  const order = Object.keys(topics)
  return [...groups]
    .map(([key, list]) => {
      list.sort(
        (a, b) =>
          a.platform.localeCompare(b.platform) ||
          (a.signal === 'weekly'
            ? Number(a.condition.match(/\d+/)?.[0]) - Number(b.condition.match(/\d+/)?.[0])
            : a.window.localeCompare(b.window)),
      )
      const { topic, signal, window } = list[0]
      return { key, topic, signal, window, list }
    })
    .sort(
      (a, b) =>
        Number(b.signal === 'weekly') - Number(a.signal === 'weekly') ||
        order.indexOf(a.topic) - order.indexOf(b.topic) ||
        a.key.localeCompare(b.key),
    )
}

export function marketPathMatches(
  link: ReturnType<typeof matchTopic>['links'][number],
  route: { catalogPathId?: string; routeRole?: string },
) {
  if (route.catalogPathId && link.paths.length) return link.paths.includes(route.catalogPathId)
  if (link.exposure === 'alt_only') return route.routeRole === 'alternate' || route.routeRole === 'secondary_alternate'
  if (link.exposure === 'main') return route.routeRole === 'primary'
  return true
}

// Compare hourly records from the same contract. Never substitute a shorter interval.
export function dailyTrend(data: MarketHistory) {
  const hour = 3600
  const end = Math.floor(data.end / hour) * hour
  const start = end - 24 * hour
  const points = data.points.filter((p) => p.time >= start && p.time <= end)
  const first = points.find((p) => p.time === start)
  const last = points.find((p) => p.time === end)
  const change = first && last ? Number(((last.value - first.value) * 100).toFixed(2)) : null
  return { points, start, end, change }
}

function weeklyMinimum(q: Quote) {
  if (q.signal !== 'weekly' || !/IMF PortWatch/i.test(q.rule) || !/transit calls/i.test(q.rule)) return
  const match = q.condition.match(/^(≥|＞)(\d+) 次$/)
  if (!match) return
  if (match[1] === '≥' && /at least/i.test(q.rule)) return Number(match[2])
  if (match[1] === '＞' && /above \d+ from/i.test(q.rule)) return Number(match[2]) + 1
}
export function sameWeeklyCondition(a: Quote, b: Quote) {
  const minimum = weeklyMinimum(a)
  return minimum !== undefined && minimum === weeklyMinimum(b) && a.topic === b.topic && a.window === b.window
}
export function conditionLabel(q: Quote) {
  const minimum = weeklyMinimum(q)
  return minimum === undefined ? q.condition : '≥' + minimum + ' 次'
}
export function previewQuotes(list: Quote[]) {
  const poly = list.filter((q) => q.platform === 'Polymarket')
  const kalshi = list.filter((q) => q.platform === 'Kalshi')
  const distance = (q: Quote) => Math.abs((midpoint(q) ?? 2) - 0.5)
  const weekly = list[0]?.signal === 'weekly'
  if (weekly) {
    const pairs = poly.flatMap((a) =>
      kalshi
        .filter((b) => sameWeeklyCondition(a, b) && midpoint(a) !== null && midpoint(b) !== null)
        .map((b) => [a, b]),
    )
    const score = ([a, b]: Quote[]) => distance(a) + distance(b)
    if (pairs.length) return pairs.sort((a, b) => score(a) - score(b))[0]
  }
  return [poly, kalshi]
    .filter((rows) => rows.length)
    .map((rows) => (weekly ? rows.reduce((a, b) => (distance(a) <= distance(b) ? a : b)) : rows[0]))
}
export function dailyLabel(data: MarketHistory, { points, change, start } = dailyTrend(data)) {
  if (change !== null) return (change > 0 ? '+' : '') + change + ' pp'
  if (!points.length) return '暂无记录'
  return data.points[0].time > start ? '不足 24h' : '缺少报价'
}
