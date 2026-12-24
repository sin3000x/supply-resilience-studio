import { describe, expect, it } from 'vitest'
import { lanes, avoidanceIds } from '../scenarioCatalog'
import { evaluateBusinessLane, recheckBusinessRoute, scoreBusinessLegs } from '../businessBackupEvaluation'
import type { PrecomputedLaneRoute } from '../multimodalDataService'
import type { AirspaceGeometry, GraphNode, RouteQuery } from '../../map/types'
import laneGeometriesJson from '../../../public/data/lane-geometries.json'
import nodesJson from '../../../public/data/graph/nodes.json'
import airspacesJson from '../../../public/data/graph/links-airspace.json'

const nodes = (nodesJson as { nodes: GraphNode[] }).nodes
const airspaces = airspacesJson as AirspaceGeometry[]
const precomputed = laneGeometriesJson as unknown as Record<string, PrecomputedLaneRoute>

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
    expect(baseMetrics.breakdown?.legs.length).toBe(seaLegs.length)

    const overriddenMetrics = scoreBusinessLegs(seaLegs, undefined, {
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
