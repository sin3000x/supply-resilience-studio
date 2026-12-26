import type { Localized, RiskScoreBreakdown, RiskScoreFactorKey } from '../types'

export const RISK_FORMULA_TEX =
  'R(t) = \\operatorname{clip}_{[0,100]}\\!\\bigl(H \\cdot C_{\\mathrm{event}} \\cdot T(t) \\cdot E\\bigr)'

export interface RiskScoreFactorMeta {
  key: RiskScoreFactorKey
  symbol: string
  tex: string
  min: number
  max: number
  neutral?: number
  format: 'int' | 'fixed2'
  label: Localized
  shortLabel: Localized
  description: Localized
  rangeLabel: string
}

export const RISK_SCORE_FACTORS: RiskScoreFactorMeta[] = [
  {
    key: 'H',
    symbol: 'H',
    tex: 'H',
    min: 0,
    max: 100,
    format: 'int',
    label: { zh: '固有危害严重度', en: 'Inherent Hazard' },
    shortLabel: { zh: '固有危害', en: 'Hazard' },
    description: {
      zh: '事件本身对航道通行、港口作业、空域航路或运力成本的物理破坏与中断烈度。',
      en: 'Physical severity and disruption intensity of the hazard on waterways, ports, airspace, or capacity.',
    },
    rangeLabel: '[0, 100]',
  },
  {
    key: 'C_event',
    symbol: 'C_event',
    tex: 'C_{\\mathrm{event}}',
    min: 0.80,
    max: 1.15,
    neutral: 1.0,
    format: 'fixed2',
    label: { zh: '跨源印证系数', en: 'Cross-Source Corroboration' },
    shortLabel: { zh: '跨源印证', en: 'Corroboration' },
    description: {
      zh: '基于多源情报交叉验证与权威机构通告的置信度调整（< 1.0 待核实，> 1.0 多源互证）。',
      en: 'Confidence multiplier from multi-source verification and official advisories (< 1.0 uncorroborated, > 1.0 corroborated).',
    },
    rangeLabel: '[0.80, 1.15]',
  },
  {
    key: 'T',
    symbol: 'T(t)',
    tex: 'T(t)',
    min: 0,
    max: 1,
    format: 'fixed2',
    label: { zh: '生命周期与时间紧迫度', en: 'Lifecycle & Urgency' },
    shortLabel: { zh: '时间紧迫', en: 'Urgency' },
    description: {
      zh: '衡量事件当前所处演化阶段（升级、持续、缓释）与距评估窗口的时间衰减权重。',
      en: 'Lifecycle phase weight reflecting escalation, persistence, or easing and recency decay relative to the evaluation window.',
    },
    rangeLabel: '[0, 1]',
  },
  {
    key: 'E',
    symbol: 'E',
    tex: 'E',
    min: 0.45,
    max: 1.25,
    neutral: 1.0,
    format: 'fixed2',
    label: { zh: '业务暴露度', en: 'Business Exposure' },
    shortLabel: { zh: '业务暴露', en: 'Exposure' },
    description: {
      zh: '受波及咽喉与枢纽同当前在途 MEA OD 线路的耦合深度（必经/主路径/仅备选）。',
      en: 'Coupling between impacted chokepoints or hubs and active MEA OD lanes (must / main / alt-only).',
    },
    rangeLabel: '[0.45, 1.25]',
  },
]

const factorMetaMap: Record<RiskScoreFactorKey, RiskScoreFactorMeta> = Object.fromEntries(
  RISK_SCORE_FACTORS.map(meta => [meta.key, meta]),
) as Record<RiskScoreFactorKey, RiskScoreFactorMeta>

export function computeRiskScore(
  factors: Pick<RiskScoreBreakdown, RiskScoreFactorKey>,
): RiskScoreBreakdown {
  const raw = factors.H.value * factors.C_event.value * factors.T.value * factors.E.value
  return {
    H: factors.H,
    C_event: factors.C_event,
    T: factors.T,
    E: factors.E,
    rawScore: Number(raw.toFixed(2)),
    score: Math.max(0, Math.min(100, Math.round(raw))),
  }
}

export function formatFactorValue(key: RiskScoreFactorKey, value: number): string {
  const meta = factorMetaMap[key]
  return meta.format === 'int' ? String(Math.round(value)) : value.toFixed(2)
}

export function normalizeFactorRatio(key: RiskScoreFactorKey, value: number): number {
  const meta = factorMetaMap[key]
  const span = meta.max - meta.min
  if (span <= 0) return 0
  return Math.max(0, Math.min(1, (value - meta.min) / span))
}
