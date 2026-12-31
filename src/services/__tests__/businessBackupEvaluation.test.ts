import { describe, expect, it } from 'vitest'
import { lanes, avoidanceIds } from '../scenarioCatalog'
import { evaluateBusinessLane, recheckBusinessRoute, scoreBusinessLegs } from '../businessBackupEvaluation'
import type { PrecomputedLaneRoute } from '../multimodalDataService'
import type { AirspaceGeometry, CompareRoute, GraphNode, RouteQuery } from '../../map/types'
import fixture from './fixtures/backup-routes.json'

const nodes = fixture.nodes as GraphNode[]
const airspaces = fixture.spaces as AirspaceGeometry[]
const precomputed = fixture.routes as unknown as Record<string, PrecomputedLaneRoute>

function queryFor(from: string, to: string, avoid: string[] = avoidanceIds): RouteQuery {
  return { from, to, modes: ['sea', 'air', 'rail', 'road'], via: [], avoid }
}

describe('businessBackupEvaluation', () => {
  it('evaluates CNSNZ-AEDXB backups under default avoidance with MCT available', () => {
    const result = evaluateBusinessLane({
      query: queryFor('CNSNZ', 'AEDXB'),
      lanes,
      nodes,
      precomputed,
      spaces: airspaces,
      language: 'zh',
    })

    expect(result.lane?.id).toBe('CNSNZ-AEDXB')
    expect(result.verdict).toBe('partial-backups-available')
    expect(result.totalBackups).toBeGreaterThanOrEqual(4)

    const air4 = result.backups.find((item) => item.path.id === 'CNSNZ-AEDXB.air.4')
    expect(air4?.availability).toBe('available')
    expect(air4?.blockedBy).toHaveLength(0)

    const sea6 = result.backups.find((item) => item.path.id === 'CNSNZ-AEDXB.sea.6')
    expect(sea6?.availability).toBe('blocked')
    expect(sea6?.blockedBy.map((b) => b.id)).toContain('chokepoint:suez-canal')

    const air5 = result.backups.find((item) => item.path.id === 'CNSNZ-AEDXB.air.5')
    expect(air5?.availability).toBe('blocked')
    expect(air5?.blockedBy.map((b) => b.id)).toContain('chokepoint:suez-canal')

    const air6 = result.backups.find((item) => item.path.id === 'CNSNZ-AEDXB.air.6')
    expect(air6?.availability).toBe('blocked')
    expect(air6?.blockedBy.map((b) => b.id)).toContain('airspace:middle-east')
  })

  it('returns all-backups-blocked for CNSNZ-OMMCT under default avoidance', () => {
    const result = evaluateBusinessLane({
      query: queryFor('CNSNZ', 'OMMCT'),
      lanes,
      nodes,
      precomputed,
      spaces: airspaces,
      language: 'zh',
    })

    expect(result.lane?.id).toBe('CNSNZ-OMMCT')
    expect(result.totalBackups).toBe(4)
    expect(result.availableBackups).toBe(0)
    expect(result.verdict).toBe('all-backups-blocked')
  })

  it('returns no-backups for CNSNZ-EGCAI', () => {
    const result = evaluateBusinessLane({
      query: queryFor('CNSNZ', 'EGCAI'),
      lanes,
      nodes,
      precomputed,
      spaces: airspaces,
      language: 'zh',
    })

    expect(result.lane?.id).toBe('CNSNZ-EGCAI')
    expect(result.totalBackups).toBe(0)
    expect(result.verdict).toBe('no-backups')
  })

  it('returns no-lane for custom OD pairs not in lanes.json', () => {
    const result = evaluateBusinessLane({
      query: queryFor('CNSHA', 'USLAX'),
      lanes,
      nodes,
      precomputed,
      spaces: airspaces,
      language: 'zh',
    })

    expect(result.lane).toBeUndefined()
    expect(result.verdict).toBe('no-lane')
  })

  it('scores business legs on multimodal-router scale and responds to parameter overrides', () => {
    const seaLegs = precomputed['CNSNZ-AEDXB.sea.1'].legs
    const baseMetrics = scoreBusinessLegs(seaLegs)
    expect(baseMetrics.costIndex).toBeGreaterThan(5)
    expect(baseMetrics.costIndex).toBeLessThan(30)
    expect(baseMetrics.breakdown?.legs.filter(leg => leg.kind !== 'transfer')).toHaveLength(seaLegs.length)
    expect(baseMetrics.transferCount).toBe(2)

    const overriddenMetrics = scoreBusinessLegs(seaLegs, {
      'mode.sea.costPer1000Km': 2.0,
      'mode.sea.speedKmh': 20,
    })
    expect(overriddenMetrics.costIndex).toBeGreaterThan(baseMetrics.costIndex)
    expect(overriddenMetrics.transitDays).toBeGreaterThan(baseMetrics.transitDays)
  })

  it('recheckBusinessRoute flips available backup to affected when its gateway is avoided', () => {
    const result = evaluateBusinessLane({
      query: queryFor('CNSNZ', 'AEDXB'),
      lanes,
      nodes,
      precomputed,
      spaces: airspaces,
      language: 'zh',
    })
    const air4 = result.backups.find((item) => item.path.id === 'CNSNZ-AEDXB.air.4')!
    expect(recheckBusinessRoute(air4.route, lanes, nodes, avoidanceIds, airspaces, 'zh')).toBe('available')
    expect(
      recheckBusinessRoute(air4.route, lanes, nodes, [...avoidanceIds, 'airport:MCT'], airspaces, 'zh'),
    ).toBe('affected')
  })
})

it('keeps catalog backups only for matching ordered stops and segment modes', () => {
  const query = queryFor('CNSNZ', 'AEDXB', [])
  const paths = (extra: Partial<RouteQuery>) => evaluateBusinessLane({
    query: { ...query, ...extra }, lanes, nodes, precomputed, language: 'zh',
  }).backups.map(item => item.path.id)
  const id = 'CNSNZ-AEDXB.air.4'
  expect(paths({ modes: [] })).toContain(id)
  expect(paths({ modes: ['sea'] })).not.toContain(id)
  expect(paths({ via: ['SZX', 'MCT'], segmentModes: ['road', 'air', 'road'] })).toContain(id)
  expect(paths({ via: ['MCT', 'SZX'] })).not.toContain(id)
  expect(paths({ via: ['MCT'], segmentModes: ['air', 'sea'] })).not.toContain(id)
})

it('charges handling and two transfers on an explicit road–sea–road itinerary', () => {
  const legs = precomputed['CNSNZ-AEDXB.sea.1'].legs
  const base = scoreBusinessLegs(legs)
  const custom = scoreBusinessLegs(legs, { 'transfer.costIndex': 2.5, 'mode.sea.baseCost': 2.5 })
  expect(custom.costIndex - base.costIndex).toBeCloseTo(3)
  expect(custom.breakdown?.legs.map(leg => leg.kind)).toEqual(['drayage', 'transfer', 'trunk', 'transfer', 'drayage'])
})

it('pairs a constrained road–air–road itinerary with its air backup, not the overall winner', () => {
  const query: RouteQuery = { ...queryFor('CNSNZ', 'AEDXB', []), via: ['SZX', 'MCT'], segmentModes: ['road', 'air', 'road'] }
  const evaluate = (systemRoutes: CompareRoute[]) =>
    evaluateBusinessLane({ query, lanes, nodes, precomputed, language: 'zh', systemRoutes })
  const backup = evaluate([]).backups.find(b => b.path.id === 'CNSNZ-AEDXB.air.4')!.route
  const via = { ...backup, businessMeta: undefined, gatewayChain: undefined, mode: 'land-air-land' as const,
    segments: query.segmentModes!.map(mode => ({ mode })), routeId: 'via' }
  const faster = { ...via, routeId: 'other', gatewayChain: 'sea' as const, metrics: { ...via.metrics, transitDays: 1 } }
  const result = evaluate([via, faster])
  expect(result.rankedSystemRoutes).toEqual([faster, via])
  expect(result.bestSystemRoute).toBe(faster)
  expect(result.bestAvailableBackup?.systemComparisonScope).toBe('same-mode')
  expect(result.bestAvailableBackup?.systemComparisonRoute).toBe(via)
})
