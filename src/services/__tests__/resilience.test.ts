import { describe, expect, it } from 'vitest'
import { computeResilience, strategies, warehouses } from '../../data/demoScenario'

describe('computeResilience', () => {
  const baselineDos = Object.fromEntries(warehouses.map(w => [w.id, w.dos]))

  it('returns baseline metrics when no strategy is enabled', () => {
    const res = computeResilience([], baselineDos, 6)
    expect(res.delay).toBe(0)
    expect(res.stockout).toBe(0)
    expect(res.roi).toBe(0)
    expect(res.payback).toBeNull()
    expect(res.afterScore).toBe(res.score)
  })

  it('improves score, SLA, and DOS when strategies are toggled under disruption', () => {
    const stressedDos = Object.fromEntries(warehouses.map(w => [w.id, w.safetyStock + 2]))
    const res = computeResilience(['salalah', 'fujairah'], stressedDos, 8)
    expect(res.afterScore).toBeGreaterThan(res.score)
    expect(res.afterSla).toBeGreaterThan(res.sla)
    expect(res.after['city:AEDXB']).toBeGreaterThan(res.before['city:AEDXB'])
    expect(res.delay).toBeGreaterThan(0)
    expect(res.stockout).toBeLessThan(0)
    expect(res.stockout).toBeGreaterThanOrEqual(-85)
  })

  it('caps stockout risk reduction at -85% even when all strategies are active', () => {
    const lowDos = Object.fromEntries(warehouses.map(w => [w.id, 1]))
    const res = computeResilience(
      strategies.map(s => s.id),
      lowDos,
      10,
    )
    expect(res.stockout).toBeGreaterThanOrEqual(-85)
  })
})
