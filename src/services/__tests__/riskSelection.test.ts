import { expect, it } from 'vitest'
import { deriveRiskSelection } from '../riskSelection'
import { events } from '../scenarioCatalog'
import type { RiskEvent } from '../../types'

it('retains feed order and the strongest exposure for each lane and mode', () => {
  const feed: RiskEvent[] = [
    {
      ...events[0],
      id: 'a',
      avoidance: ['x'],
      lanes: [
        { id: 'one', mode: 'air', exposure: 'shared' },
        { id: 'two', mode: 'sea', exposure: 'main' },
      ],
    },
    {
      ...events[1],
      id: 'b',
      avoidance: ['y', 'x'],
      lanes: [
        { id: 'one', mode: 'air', exposure: 'must' },
        { id: 'one', mode: 'sea', exposure: 'alt_only' },
      ],
    },
  ]
  expect(deriveRiskSelection(feed, ['b', 'a', 'b', 'unknown'])).toEqual({
    selectedEvents: feed,
    impacts: [feed[1].lanes[0], feed[0].lanes[1], feed[1].lanes[1]],
    laneIds: ['one', 'two'],
    avoidance: ['x', 'y'],
  })
  expect(deriveRiskSelection(feed, [])).toEqual({
    selectedEvents: [],
    impacts: [],
    laneIds: [],
    avoidance: [],
  })
})
