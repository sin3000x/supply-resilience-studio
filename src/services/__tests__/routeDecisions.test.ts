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
