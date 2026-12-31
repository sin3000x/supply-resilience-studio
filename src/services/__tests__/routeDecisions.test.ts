import { groupRouteCorridors } from '../../map/routeCorridors'
import { describe, expect, it } from 'vitest'
import { evaluateBusinessLane } from '../businessBackupEvaluation'
import { lanes } from '../scenarioCatalog'
import { laneSelection, matchesRouteQuery, planKey, updateRouteSelection, isCurrentAdoption } from '../routeDecisions'
import type { CompareRoute, RouteQuery } from '../../map/types'

const baseQuery: RouteQuery = {
  from: 'CNSNZ',
  to: 'AEDXB',
  via: [],
  modes: ['sea', 'air'],
  avoid: [],
}

const makeRoute = (overrides: Partial<CompareRoute> = {}): CompareRoute => ({
  routeId: 'r1',
  rawRouteId: 'raw-r1',
  signature: 'sig-r1',
  mode: 'sea',
  legs: [],
  waypoints: [],
  nodeSequence: ['CNSNZ', 'AEDXB'],
  chokepoints: [],
  metrics: { distanceKm: 10000, transitDays: 18, costIndex: 1 },
  compareGroup: 'disrupted',
  compareRole: 'detour',
  isAffected: false,
  deltaDays: 2,
  deltaKm: 800,
  costMultiplier: 1.15,
  showDelta: true,
  ...overrides,
})

describe('routeDecisions', () => {
  it('resolves known lane IDs and falls back to OD label for custom pairs', () => {
    expect(planKey({ from: 'CNSNZ', to: 'AEDXB' })).toBe('CNSNZ-AEDXB')
    expect(planKey({ from: 'CNSHA', to: 'CUSTOM' })).toBe('CNSHA → CUSTOM')
  })

  it('matches disrupted routes and enforces via role when via stops are selected', () => {
    expect(matchesRouteQuery(makeRoute(), baseQuery)).toBe(true)
    expect(matchesRouteQuery(makeRoute({ compareGroup: 'baseline' }), baseQuery)).toBe(false)

    const viaQuery: RouteQuery = { ...baseQuery, via: ['port:OMSLL'] }
    expect(matchesRouteQuery(makeRoute({ compareRole: 'detour' }), viaQuery)).toBe(false)
    expect(matchesRouteQuery(makeRoute({ compareRole: 'via' }), viaQuery)).toBe(true)
  })
})

it('groups shared corridors while separating blocked routes and choosing the hovered representative', () => {
  const a = makeRoute({ routeId: 'a' })
  const b = makeRoute({ routeId: 'b' })
  const c = makeRoute({ routeId: 'c', compareRole: 'baseline-affected' })
  const result = groupRouteCorridors([a, b, c], {
    language: 'zh',
    focusedId: 'b',
    selectedId: 'a',
    hoveredRouteId: 'b',
    badgeByRouteId: new Map([
      ['a', 'S1'],
      ['b', 'S2'],
    ]),
    colorBy: 'source',
    focusMode: true,
  })
  expect(result.renderedMapRoutes.map((route) => route.routeId)).toEqual(['b', 'c'])
  expect(result.renderedMapRoutes[0].routeBadge).toBe('S1/S2')
  expect(result.renderedMapRoutes[1].muted).toBe(true)
  expect(result.repIdByMemberId.get('a')).toBe('b')
  expect(result.hoveredRouteIds).toEqual(new Set(['a', 'b']))
})

it('maps affected modes to a clean OD query without custom endpoints or via stops', () => {
  expect(laneSelection(['sea-air', 'sea'])).toEqual({ modes: ['sea', 'air'], via: [] })
  expect(laneSelection(['sea-land'])).toEqual({ modes: ['sea', 'rail', 'road'], via: [] })
  expect(laneSelection(['air'])).toEqual({ modes: ['air'], via: [] })
})

it('uses the selected objective for system picks and same-mode comparisons without renumbering', () => {
  const make = (id: string, transitDays: number, costIndex: number) =>
    makeRoute({ routeId: id, metrics: { transitDays, costIndex, distanceKm: 9000 } })
  const systemRoutes = [make('S1', 12, 20), make('S2', 3, 75), make('S3', 16, 10)]
  for (const [objective, expected] of [['fastest', 'S2'], ['cheapest', 'S3']] as const) {
    const result = evaluateBusinessLane({ query: baseQuery, lanes, nodes: [], systemRoutes, objective, language: 'zh' })
    expect(result.bestSystemRoute?.routeId).toBe(expected)
    expect(result.backups.find(item => item.mode === 'sea')?.systemComparisonRoute?.routeId).toBe(expected)
    expect(systemRoutes.map(route => route.routeId)).toEqual(['S1', 'S2', 'S3'])
  }
})

it('compares mixed business backups against the same chain even without precomputed geometry', () => {
  const air = makeRoute({ mode: 'air', routeId: 'direct', metrics: { distanceKm: 5000, transitDays: 2, costIndex: 20 } })
  const mixed = makeRoute({ mode: 'air', gatewayChain: 'air-sea', routeId: 'mixed' })
  const evaluate = (systemRoutes: CompareRoute[]) => evaluateBusinessLane({
    query: { ...baseQuery, modes: ['air', 'sea', 'road'] }, lanes, nodes: [], systemRoutes, objective: 'fastest', language: 'zh',
  }).backups
  const backups = evaluate([air, mixed])
  expect(backups.find(b => b.route.gatewayChain === 'air-sea')?.systemComparisonRoute).toBe(mixed)
  expect(backups.find(b => b.route.gatewayChain === 'air')?.systemComparisonRoute).toBe(air)
  expect(evaluate([air]).find(b => b.route.gatewayChain === 'air-sea')?.systemComparisonScope).toBe('overall')
})

it('keeps selection and pairing visible during preview and identifies the timed corridor member', () => {
  const routes = ['a', 'b', 'c', 'd', 'e'].map((routeId) =>
    makeRoute({ routeId, nodeSequence: ['from', routeId === 'd' ? 'b' : routeId, 'to'] }),
  )
  const options = {
    language: 'zh' as const,
    focusedId: 'a',
    selectedId: 'a',
    pairedRouteId: 'd',
    hoveredRouteId: 'c',
    badgeByRouteId: new Map(routes.map((r, i) => [r.routeId, `S${i + 1}`])),
    colorBy: 'source' as const,
    focusMode: true,
  }
  const result = groupRouteCorridors(routes, options)
  expect(result.membersByRep.get('d')).toEqual(['b', 'd'])
  expect(result.renderedMapRoutes.map(r => r.muted)).toEqual([false, false, false, true])
  expect(result.renderedMapRoutes[1].routeBadgeDetail).toBe('对照 S4 18.0天')
  const preview = groupRouteCorridors(routes, { ...options, hoveredRouteId: 'b' })
  expect(preview.renderedMapRoutes[1].routeBadgeDetail).toBe('对照 S4 18.0天')
  const all = groupRouteCorridors(routes, { ...options, focusMode: false })
  expect(all.renderedMapRoutes.some(r => r.muted || r.pairedFocus)).toBe(false)
})

it('retains valid segment constraints when toggling unrelated modes', () => {
  const selection = { ...baseQuery, modes: ['sea', 'air', 'road'], via: ['SZX', 'MCT'], segmentModes: ['road', 'air', 'road'] } satisfies RouteQuery
  expect(updateRouteSelection(selection, { modes: ['air', 'road'] }).segmentModes).toEqual(selection.segmentModes)
  expect(updateRouteSelection(selection, { modes: ['road'] }).segmentModes).toBeUndefined()
  expect(updateRouteSelection(selection, { via: ['SZX'] }).segmentModes).toBeUndefined()
})

it('keeps adoption snapshots distinct after a cost-only change and accepts restored settings', () => {
  const saved = { query: baseQuery, option: makeRoute(), overrides: {} }
  const changed = { 'mode.sea.baseCost': 4 }
  expect(isCurrentAdoption(saved, saved.option, changed)).toBe(false)
  expect(isCurrentAdoption(saved, saved.option, {})).toBe(true)
  expect(isCurrentAdoption(saved, makeRoute({ metrics: { ...saved.option.metrics, costIndex: 4 } }), {})).toBe(false)
})
