import { groupRouteCorridors } from '../../map/routeCorridors'
import { describe, expect, it } from 'vitest'
import { matchesRouteQuery, planKey } from '../routeDecisions'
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
