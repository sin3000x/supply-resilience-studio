import { expect, it } from 'vitest'
import { detourTooltip } from '../detour-labels'

it('labels only estimated legs, with each affected airspace once and unknown IDs preserved', () => {
  const names = (id: string) => id === 'ME' ? '中东空域' : undefined
  const leg = { detourEstimated: true, detouredAround: ['ME', 'ME', 'OTHER'] }
  expect(detourTooltip(leg, 'zh', names)).toBe('绕行估算 · 避让空域：中东空域、OTHER')
  expect(detourTooltip({ detourEstimated: true }, 'zh', names)).toBe('绕行估算')
  expect(detourTooltip({ ...leg, detourEstimated: false }, 'zh', names)).toBe('')
})
