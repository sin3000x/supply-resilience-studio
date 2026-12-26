import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractPathResourceSlots, laneRouteNodes, loadRiskLaneRoutes, segmentTransportLabel } from '../laneRoutes'
import { multimodalDataService, type PrecomputedLaneRoute } from '../multimodalDataService'
import type { GraphNode } from '../../map/types'
import type { Mode, ReferenceLane } from '../../types'

const graph: GraphNode[] = [
  { id: 'CNSNZ', refId: 'city:CNSNZ', type: 'city', lon: 114.06, lat: 22.54, name_zh: '深圳', name_en: 'Shenzhen' },
  { id: 'HKHKG', refId: 'city:HKHKG', type: 'city', lon: 114.17, lat: 22.32, name_zh: '香港', name_en: 'Hong Kong' },
  { id: 'CNDGG', refId: 'city:CNDGG', type: 'city', lon: 113.75, lat: 23.02, name_zh: '东莞', name_en: 'Dongguan' },
  { id: 'AEDXB', refId: 'city:AEDXB', type: 'city', lon: 55.27, lat: 25.2, name_zh: '迪拜', name_en: 'Dubai' },
  { id: 'AEJEA', refId: 'port:AEJEA', type: 'port', lon: 55.06, lat: 24.99, name_zh: '杰贝阿里', name_en: 'Jebel Ali' },
  { id: 'AEFJR', refId: 'port:AEFJR', type: 'port', lon: 56.36, lat: 25.19, name_zh: '富查伊拉', name_en: 'Fujairah' },
]

function makePrecomputed(
  mode: Mode,
  nodeSequence: string[],
  distanceKm: number,
  transitDays: number,
): PrecomputedLaneRoute {
  return {
    mode,
    nodeSequence,
    waypoints: [],
    chokepoints: [],
    metrics: { distanceKm, transitDays, costIndex: 1 },
    legs: [
      {
        kind: 'line',
        mode,
        from: nodeSequence[0],
        to: nodeSequence[nodeSequence.length - 1],
        distanceKm,
        geometry: [
          [114.06, 22.54],
          [55.27, 25.2],
        ],
      },
    ],
  }
}

describe('loadRiskLaneRoutes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads the graph only for missing primary geometries and preserves schematic fallback', async () => {
    const lane: ReferenceLane = {
      id: 'CNSNZ-AEDXB',
      origin: 'origin:CNSNZ',
      destination: 'destination:AEDXB',
      modes: {
        sea: {
          confidence: 'high',
          anchor_exposure: {},
          paths: [
            { id: 'main', role: 'primary', anchors: ['port:AEJEA'] },
            { id: 'backup', role: 'alternate', anchors: ['port:AEFJR'] },
          ],
        },
      },
    }
    const main = makePrecomputed('sea', ['CNSNZ', 'AEJEA', 'AEDXB'], 6100, 18)
    const nodes = vi.spyOn(multimodalDataService, 'nodes').mockResolvedValue(graph)
    const geometries = vi.spyOn(multimodalDataService, 'laneGeometries').mockResolvedValue({ main })
    const routes = await loadRiskLaneRoutes([lane])
    expect(nodes).not.toHaveBeenCalled()
    expect(routes).toMatchObject([{ catalogPathId: 'main', modeled: false, legs: main.legs }])

    geometries.mockResolvedValue({ main: { ...main, legs: [] } })
    const fallback = await loadRiskLaneRoutes([lane])
    expect(nodes).toHaveBeenCalledTimes(1)
    expect(fallback).toMatchObject([{ modeled: true, nodeSequence: ['CNSNZ', 'AEJEA', 'AEDXB'] }])
    expect(await loadRiskLaneRoutes([lane], graph)).toEqual(fallback)
    expect(nodes).toHaveBeenCalledTimes(1)
  })

  it('returns all primary paths across all lanes, excludes alternates, deduplicates within a lane, and clears touchesAvoidance', async () => {
    const lanes: ReferenceLane[] = [
      {
        id: 'CNSNZ-AEDXB',
        origin: 'origin:CNSNZ',
        destination: 'destination:AEDXB',
        modes: {
          sea: {
            confidence: 'high',
            anchor_exposure: {},
            paths: [
              { id: 'CNSNZ-AEDXB.sea.1', role: 'primary', anchors: ['port:AEJEA'] },
              { id: 'CNSNZ-AEDXB.sea.2', role: 'primary', anchors: ['port:AEFJR', 'port:AEJEA'] },
              { id: 'CNSNZ-AEDXB.sea.dup', role: 'primary', anchors: ['port:AEJEA'] },
              { id: 'CNSNZ-AEDXB.sea.alt', role: 'alternate', anchors: ['port:AEJEA'] },
              { id: 'CNSNZ-AEDXB.sea.sec', role: 'secondary_alternate', anchors: ['port:AEFJR'] },
            ],
          },
          air: {
            confidence: 'high',
            anchor_exposure: {},
            paths: [
              { id: 'CNSNZ-AEDXB.air.1', role: 'primary', anchors: ['city:AEDXB'] },
              { id: 'CNSNZ-AEDXB.air.2', role: 'primary', anchors: ['city:AEDXB'] },
              { id: 'CNSNZ-AEDXB.air.alt', role: 'alternate', anchors: ['city:AEDXB'] },
            ],
          },
        },
      },
      {
        id: 'HKHKG-AEDXB',
        origin: 'origin:HKHKG',
        destination: 'destination:AEDXB',
        modes: {
          sea: {
            confidence: 'high',
            anchor_exposure: {},
            paths: [
              { id: 'HKHKG-AEDXB.sea.1', role: 'primary', anchors: ['port:AEJEA'] },
            ],
          },
        },
      },
      {
        id: 'CNDGG-AEDXB',
        origin: 'origin:CNDGG',
        destination: 'destination:AEDXB',
        modes: {
          rail: {
            confidence: 'medium',
            anchor_exposure: {},
            paths: [
              { id: 'CNDGG-AEDXB.rail.1', role: 'alternate', anchors: ['city:AEDXB'] },
            ],
          },
        },
      },
    ]

    vi.spyOn(multimodalDataService, 'laneGeometries').mockResolvedValue({
      'CNSNZ-AEDXB.sea.1': makePrecomputed('sea', ['CNSNZ', 'AEJEA', 'AEDXB'], 6100, 18),
      'CNSNZ-AEDXB.sea.2': makePrecomputed('sea', ['CNSNZ', 'AEFJR', 'AEJEA', 'AEDXB'], 6250, 19),
      // Same signature as CNSNZ-AEDXB.sea.1 — should be deduplicated within CNSNZ-AEDXB.
      'CNSNZ-AEDXB.sea.dup': makePrecomputed('sea', ['CNSNZ', 'AEJEA', 'AEDXB'], 6100, 18),
      'CNSNZ-AEDXB.sea.alt': makePrecomputed('sea', ['CNSNZ', 'AEJEA', 'AEDXB'], 6900, 22),
      'CNSNZ-AEDXB.sea.sec': makePrecomputed('sea', ['CNSNZ', 'AEFJR', 'AEDXB'], 7100, 24),
      'CNSNZ-AEDXB.air.1': makePrecomputed('air', ['CNSNZ', 'DXB', 'AEDXB'], 5900, 2),
      'CNSNZ-AEDXB.air.2': makePrecomputed('air', ['CNSNZ', 'DWC', 'AEDXB'], 5920, 2.1),
      'CNSNZ-AEDXB.air.alt': makePrecomputed('air', ['CNSNZ', 'AUH', 'AEDXB'], 5980, 2.5),
      // Same signature as CNSNZ-AEDXB.sea.1 — should NOT be dropped because it belongs to a different lane.
      'HKHKG-AEDXB.sea.1': makePrecomputed('sea', ['CNSNZ', 'AEJEA', 'AEDXB'], 6100, 18),
      'CNDGG-AEDXB.rail.1': makePrecomputed('rail', ['CNDGG', 'AEDXB'], 6500, 16),
    })

    const routes = await loadRiskLaneRoutes(lanes, graph)

    expect(routes.map(route => route.catalogPathId)).toEqual([
      'CNSNZ-AEDXB.sea.1',
      'CNSNZ-AEDXB.sea.2',
      'CNSNZ-AEDXB.air.1',
      'CNSNZ-AEDXB.air.2',
      'HKHKG-AEDXB.sea.1',
    ])
    expect(routes.every(route => route.routeRole === 'primary')).toBe(true)
    expect(routes.every(route => route.touchesAvoidance === false)).toBe(true)
  })
})

describe('extractPathResourceSlots', () => {
  const nodes = laneRouteNodes([
    ...graph,
    { id: 'CNYTN', refId: 'port:CNYTN', type: 'port', lon: 114.27, lat: 22.57, name_zh: '盐田', name_en: 'Yantian' },
    { id: 'SZX', refId: 'airport:SZX', type: 'airport', lon: 113.81, lat: 22.64, name_zh: '宝安机场', name_en: 'SZX' },
    { id: 'IST', refId: 'airport:IST', type: 'airport', lon: 28.75, lat: 41.27, name_zh: '伊斯坦布尔机场', name_en: 'IST' },
    { id: 'TRMER', refId: 'port:TRMER', type: 'port', lon: 34.63, lat: 36.79, name_zh: '梅尔辛港', name_en: 'Mersin' },
    { id: 'SAJED', refId: 'port:SAJED', type: 'port', lon: 39.17, lat: 21.48, name_zh: '吉达港', name_en: 'Jeddah' },
  ])

  const lane: ReferenceLane = {
    id: 'CNSNZ-AEDXB',
    origin: 'origin:CNSNZ',
    destination: 'destination:AEDXB',
    modes: {},
  }

  it('extracts sea gateways and road/sea segments while skipping countries, seas, and chokepoints', () => {
    const slots = extractPathResourceSlots(
      {
        id: 'CNSNZ-AEDXB.sea.1',
        role: 'primary',
        anchors: [
          'city:CNSNZ',
          'country:CN',
          'port:CNYTN',
          'sea:south-china-sea',
          'chokepoint:strait-of-malacca',
          'port:AEJEA',
          'country:AE',
          'city:AEDXB',
        ],
      },
      lane,
      'sea',
      nodes,
    )

    expect(slots.gateways).toEqual([
      { anchorId: 'port:CNYTN', kind: 'port' },
      { anchorId: 'port:AEJEA', kind: 'port' },
    ])
    expect(slots.segments).toEqual([
      { key: 'city:CNSNZ>port:CNYTN', fromId: 'city:CNSNZ', toId: 'port:CNYTN', mode: 'road' },
      { key: 'port:CNYTN>port:AEJEA', fromId: 'port:CNYTN', toId: 'port:AEJEA', mode: 'sea' },
      { key: 'port:AEJEA>city:AEDXB', fromId: 'port:AEJEA', toId: 'city:AEDXB', mode: 'road' },
    ])
  })

  it('treats AEFJR->AEJEA as a road land-bridge segment instead of sea', () => {
    const slots = extractPathResourceSlots(
      {
        id: 'CNSNZ-AEDXB.sea.2',
        role: 'primary',
        anchors: ['city:CNSNZ', 'port:CNYTN', 'port:AEFJR', 'port:AEJEA', 'city:AEDXB'],
      },
      lane,
      'sea',
      nodes,
    )

    expect(slots.gateways.map(gw => gw.anchorId)).toEqual(['port:CNYTN', 'port:AEFJR', 'port:AEJEA'])
    expect(slots.segments.map(seg => [seg.key, seg.mode])).toEqual([
      ['city:CNSNZ>port:CNYTN', 'road'],
      ['port:CNYTN>port:AEFJR', 'sea'],
      ['port:AEFJR>port:AEJEA', 'road'],
      ['port:AEJEA>city:AEDXB', 'road'],
    ])
  })

  it('classifies multimodal air + road + sea segments accurately', () => {
    const slots = extractPathResourceSlots(
      {
        id: 'CNSNZ-AEDXB.air.5',
        role: 'alternate',
        anchors: [
          'city:CNSNZ',
          'airport:SZX',
          'airport:IST',
          'country:TR',
          'port:TRMER',
          'sea:mediterranean-sea',
          'chokepoint:suez-canal',
          'port:SAJED',
          'city:AEDXB',
        ],
      },
      lane,
      'air',
      nodes,
    )

    expect(slots.gateways.map(gw => gw.anchorId)).toEqual([
      'airport:SZX',
      'airport:IST',
      'port:TRMER',
      'port:SAJED',
    ])
    expect(slots.segments.map(seg => [seg.key, seg.mode])).toEqual([
      ['city:CNSNZ>airport:SZX', 'road'],
      ['airport:SZX>airport:IST', 'air'],
      ['airport:IST>port:TRMER', 'road'],
      ['port:TRMER>port:SAJED', 'sea'],
      ['port:SAJED>city:AEDXB', 'road'],
    ])
    expect(segmentTransportLabel('road', 'zh')).toBe('卡运')
    expect(segmentTransportLabel('sea', 'zh')).toBe('海运')
    expect(segmentTransportLabel('air', 'zh')).toBe('空运')
    expect(segmentTransportLabel('rail', 'zh')).toBe('铁运')
  })
})

it('reuses indexes only for the same node snapshot and preserves alias lookup', () => {
  const index = laneRouteNodes(graph)
  expect(laneRouteNodes(graph)).toBe(index)
  expect(index.point('city:CNSNZ')).toBe(index.byId.get('CNSNZ'))
  const updated = { ...graph[0], name_zh: '更新后的深圳' }
  const next = laneRouteNodes([updated, ...graph.slice(1)])
  expect(next.point('city:CNSNZ')).toBe(updated)
  expect(index.point('city:CNSNZ')).toBe(graph[0])
})
