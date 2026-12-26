import { expect, it } from 'vitest'
import { prepareRoutes, prepareSpaces, type MapRoute } from '../canvas-renderer'

it('reuses geometry across highlights but recalculates airspace blocks and new coordinates', () => {
  const route: MapRoute = {
    routeId: 'test',
    mode: 'air',
    compareRole: 'baseline-affected',
    legs: [
      {
        kind: 'line',
        mode: 'air',
        from: 'a',
        to: 'b',
        geometry: [
          [-3, 0],
          [3, 0],
        ],
      },
    ],
    nodeSequence: ['a', 'b'],
    waypoints: [],
    chokepoints: [],
  }
  const spaces = prepareSpaces([
    {
      id: 'zone',
      lat: 0,
      lon: 0,
      boxes: [{ minLon: -1, maxLon: 1, minLat: -1, maxLat: 1 }],
    },
  ])
  const before = prepareRoutes([route], spaces, [])[0].legs[0]
  const highlighted = prepareRoutes([{ ...route, emphasis: 'focus' }], spaces, ['zone'])[0].legs[0]
  expect(highlighted.path).toBe(before.path)
  expect(before.blocked).toHaveLength(0)
  expect(highlighted.blocked).toHaveLength(1)
  const changed: MapRoute = {
    ...route,
    legs: [
      {
        ...route.legs[0],
        geometry: [
          [-3, 5],
          [3, 5],
        ],
      },
    ],
  }
  const after = prepareRoutes([changed], spaces, ['zone'])[0].legs[0]
  expect(after.path).not.toBe(before.path)
  expect(after.blocked).toHaveLength(0)
})
