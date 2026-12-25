import { describe, expect, it } from 'vitest'
import { buildRecentNewsEvents } from '../newsSnapshotService'
import { lanes } from '../scenarioCatalog'
import { RISK_SCORE_FACTORS, computeRiskScore, formatFactorValue, normalizeFactorRatio } from '../riskScoring'

describe('riskScoring', () => {
  it('computes R(t) = clip[0, 100](H * C_event * T(t) * E)', () => {
    const result = computeRiskScore({
      H: { value: 82, rationale: { zh: '危害', en: 'Hazard' } },
      C_event: { value: 1.10, rationale: { zh: '印证', en: 'Corroboration' } },
      T: { value: 0.94, rationale: { zh: '紧迫', en: 'Urgency' } },
      E: { value: 1.10, rationale: { zh: '暴露', en: 'Exposure' } },
    })
    expect(result.rawScore).toBeCloseTo(93.27, 2)
    expect(result.score).toBe(93)
  })

  it('clips scores to [0, 100]', () => {
    const over = computeRiskScore({
      H: { value: 100, rationale: { zh: '高', en: 'High' } },
      C_event: { value: 1.15, rationale: { zh: '高', en: 'High' } },
      T: { value: 1.0, rationale: { zh: '高', en: 'High' } },
      E: { value: 1.25, rationale: { zh: '高', en: 'High' } },
    })
    expect(over.rawScore).toBeCloseTo(143.75, 2)
    expect(over.score).toBe(100)

    const zero = computeRiskScore({
      H: { value: 0, rationale: { zh: '零', en: 'Zero' } },
      C_event: { value: 0.80, rationale: { zh: '低', en: 'Low' } },
      T: { value: 0, rationale: { zh: '零', en: 'Zero' } },
      E: { value: 0.45, rationale: { zh: '低', en: 'Low' } },
    })
    expect(zero.score).toBe(0)
  })

  it('formats and normalizes factor values within configured bounds', () => {
    expect(formatFactorValue('H', 82)).toBe('82')
    expect(formatFactorValue('C_event', 1.1)).toBe('1.10')
    expect(formatFactorValue('T', 0.9)).toBe('0.90')
    expect(formatFactorValue('E', 1.2)).toBe('1.20')

    expect(normalizeFactorRatio('H', 50)).toBeCloseTo(0.5, 4)
    expect(normalizeFactorRatio('C_event', 1.15)).toBe(1)
    expect(normalizeFactorRatio('C_event', 0.80)).toBe(0)
    expect(normalizeFactorRatio('E', 0.45)).toBe(0)
    expect(normalizeFactorRatio('E', 1.25)).toBe(1)
  })

  it('populates valid scoreBreakdown and rationales for every snapshot event', () => {
    const events = buildRecentNewsEvents(lanes)
    expect(events.length).toBeGreaterThanOrEqual(5)

    const expectedScores: Record<string, number> = {
      'EVT-202612-01': 93,
      'EVT-202612-02': 86,
      'EVT-202612-03': 81,
      'EVT-202612-04': 77,
      'EVT-202612-05': 74,
    }

    for (const event of events) {
      expect(event.scoreBreakdown).toBeDefined()
      const bd = event.scoreBreakdown!
      expect(event.score).toBe(bd.score)
      if (event.id in expectedScores) {
        expect(event.score).toBe(expectedScores[event.id])
      }

      for (const meta of RISK_SCORE_FACTORS) {
        const factor = bd[meta.key]
        expect(factor.value).toBeGreaterThanOrEqual(meta.min)
        expect(factor.value).toBeLessThanOrEqual(meta.max)
        expect(factor.rationale.zh.trim().length).toBeGreaterThan(0)
        expect(factor.rationale.en.trim().length).toBeGreaterThan(0)
      }
    }
  })
})
