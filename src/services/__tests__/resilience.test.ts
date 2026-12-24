import { describe, expect, it } from 'vitest'
import { computeResilience, laneLabel, strategies, warehouses } from '../scenarioCatalog'
import { buildDefaultScenarioBrief } from '../simulationContext'
import type { RiskEvent } from '../../types'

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

describe('buildDefaultScenarioBrief', () => {
  it('includes all six required sections and reflects events and lane IDs in zh', () => {
    const event = {
      id: 'ev-1',
      title: { zh: '霍尔木兹海峡通行风险升级', en: 'Hormuz transit risk escalation' },
    } as RiskEvent
    const brief = buildDefaultScenarioBrief([event], ['CNSNZ-AEDXB', 'CNSNZ-SARUH'], 'zh')
    expect(brief).toContain('一、核心问题')
    expect(brief).toContain('二、情景背景')
    expect(brief).toContain('三、本次事件')
    expect(brief).toContain('1. 霍尔木兹海峡通行风险升级')
    expect(brief).toContain('四、影响范围')
    expect(brief).toContain('1. 受影响 OD 线路：CNSNZ-AEDXB、CNSNZ-SARUH。')
    expect(brief).toContain('五、讨论要点')
    expect(brief).toContain('六、推演边界')
  })

  it('handles empty events and lanes gracefully', () => {
    const brief = buildDefaultScenarioBrief([], [], 'zh')
    expect(brief).toContain('1. 当前未勾选具体扰动事件')
    expect(brief).toContain('暂未触发直接受影响 OD 线路')
  })
})

describe('laneLabel', () => {
  it('displays country names for Dubai market-country destinations and keeps Dubai as city', () => {
    expect(laneLabel('CNSNZ-SARUH', 'zh')).toBe('深圳 → 沙特阿拉伯')
    expect(laneLabel('CNSNZ-KWKWI', 'zh')).toBe('深圳 → 科威特')
    expect(laneLabel('CNSNZ-QADOH', 'zh')).toBe('深圳 → 卡塔尔')
    expect(laneLabel('CNSNZ-OMMCT', 'zh')).toBe('深圳 → 阿曼')
    expect(laneLabel('CNSNZ-BHAMH', 'zh')).toBe('深圳 → 巴林')
    expect(laneLabel('CNSNZ-EGCAI', 'zh')).toBe('深圳 → 埃及')
    expect(laneLabel('CNSNZ-AEDXB', 'zh')).toBe('深圳 → 迪拜')
  })
})
