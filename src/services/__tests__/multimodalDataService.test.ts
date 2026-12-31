import { afterEach, expect, it, vi } from 'vitest'
import type { RouteQuery } from '../../map/types'
import { setRouteParamOverrides } from '../routeParams'
import { multimodalDataService } from '../multimodalDataService'

const query: RouteQuery = { from: 'CNSNZ', to: 'AEDXB', modes: ['sea'], via: [], avoid: [] }

afterEach(() => {
  setRouteParamOverrides({})
  vi.unstubAllGlobals()
})

it('deduplicates only identical comparisons and omits params after reset', async () => {
  const bodies: string[] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    bodies.push(String(init.body))
    return Response.json({})
  })
  const original = multimodalDataService.compare(query)
  const params = { 'mode.sea.speedKmh': 25, 'mode.sea.baseCost': 2 }
  setRouteParamOverrides(params)
  const custom = multimodalDataService.compare(query)
  setRouteParamOverrides({ 'mode.sea.baseCost': 2, 'mode.sea.speedKmh': 25 })
  expect(multimodalDataService.compare(query)).toBe(custom)
  expect(custom).not.toBe(original)
  await Promise.all([original, custom])
  setRouteParamOverrides({})
  await multimodalDataService.compare(query)
  expect(bodies).toHaveLength(3)
  expect(JSON.parse(bodies[0])).not.toHaveProperty('params')
  expect(JSON.parse(bodies[1]).params).toEqual(params)
  expect(bodies[2]).toBe(bodies[0])
})

it('automatically includes sea-air only when both sea and air are selected', async () => {
  const bodies: Array<{ modes: string[] }> = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)))
    return Response.json({})
  })
  await Promise.all([
    multimodalDataService.compare({ ...query, modes: ['sea', 'air'] }),
    multimodalDataService.compare({ ...query, modes: ['sea'] }),
    multimodalDataService.compare({ ...query, modes: ['air'] }),
  ])
  expect(bodies[0].modes).toEqual(['sea', 'air', 'sea-air'])
  expect(bodies[1].modes).toEqual(['sea'])
  expect(bodies[2].modes).toEqual(['air'])
})

it('isolates endpoints and releases failed requests for retry', async () => {
  const fetchMock = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ alternatives: [] }))
    .mockResolvedValueOnce(Response.json({ routes: [] }))
  vi.stubGlobal('fetch', fetchMock)
  const failed = multimodalDataService.routes(query)
  expect(multimodalDataService.routes(query)).toBe(failed)
  const comparison = multimodalDataService.compare(query)
  await expect(failed).rejects.toThrow('offline')
  await expect(comparison).resolves.toEqual({ alternatives: [] })
  await expect(multimodalDataService.routes(query)).resolves.toEqual({ routes: [] })
  expect(fetchMock.mock.calls.map(([url]) => url.split('/v1/')[1])).toEqual(['routes', 'routes/compare', 'routes'])
})

it('keeps ordered segment modes in both endpoints and separates pending itineraries', async () => {
  const bodies: RouteQuery[] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)))
    return Response.json({})
  })
  const fixed: RouteQuery = { ...query, via: ['SZX'], modes: ['road', 'air'], segmentModes: ['road', 'air'] }
  await Promise.all([
    multimodalDataService.routes(fixed),
    multimodalDataService.routes({ ...fixed, segmentModes: ['air', 'road'] }),
    multimodalDataService.compare(fixed),
  ])
  expect(bodies.map(body => body.segmentModes)).toEqual([['road', 'air'], ['air', 'road'], ['road', 'air']])
})

it('does not compare routes scored with a different Router model', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ meta: { modelVersion: 'old' }, routes: [] }))
  await expect(multimodalDataService.routes(query)).rejects.toThrow('计价版本不一致')
})
