import { lazy, Suspense } from 'react'
import 'katex/dist/katex.min.css'
import { Calculator } from 'lucide-react'
import { severity } from '../../services/scenarioCatalog'
import { RISK_FORMULA_TEX, RISK_SCORE_FACTORS, formatFactorValue, normalizeFactorRatio } from '../../services/riskScoring'
import type { Translator } from '../../i18n'
import type { Language, RiskEvent, RiskScoreBreakdown } from '../../types'
import { Badge, Modal } from '../ui'

export { RISK_FORMULA_TEX } from '../../services/riskScoring'

// Vite renders the always-visible formula with the same KaTeX version as the detail views.
declare const __RISK_FORMULA_HTML__: string
const DetailFormula = lazy(() => import('./DetailFormula'))

export const RISK_FORMULA_DISPLAY_TEX =
  'R(t) = \\operatorname{clip}_{[0, 100]}\\!\\Bigl(H \\times C_{\\mathrm{event}} \\times T(t) \\times E\\Bigr)'

export function MathFormula(props: { tex: string; display?: boolean; className?: string }) {
  if (props.tex === RISK_FORMULA_TEX && !props.display && !props.className) {
    return <span className="math-formula is-inline" dangerouslySetInnerHTML={{ __html: __RISK_FORMULA_HTML__ }} />
  }
  return (
    <Suspense fallback={null}>
      <DetailFormula {...props} />
    </Suspense>
  )
}

export function RiskScoreModelModal({
  events,
  language,
  close,
  t,
}: {
  events: RiskEvent[]
  language: Language
  close: () => void
  t: Translator
}) {
  const zh = language === 'zh'
  const scoredEvents = events.filter(event => event.scoreBreakdown)

  return (
    <Modal
      title={zh ? '风险评分模型' : 'Risk Scoring Model'}
      close={close}
      t={t}
      className="score-model-modal"
    >
      <div className="score-formula-hero">
        <div className="score-formula-label">
          <Calculator size={14} />
          <span>{zh ? '综合动态风险分计算公式' : 'Composite Dynamic Risk Formula'}</span>
        </div>
        <div className="score-formula-math">
          <MathFormula tex={RISK_FORMULA_DISPLAY_TEX} display />
        </div>
        <div className="score-tier-legend">
          <span className="tone-critical"><i />{zh ? '≥ 85 危急' : '≥ 85 Critical'}</span>
          <span className="tone-high"><i />{zh ? '75–84 高风险' : '75–84 High'}</span>
          <span className="tone-guarded"><i />{zh ? '< 75 警戒' : '< 75 Guarded'}</span>
        </div>
      </div>

      <div className="score-factor-grid">
        {RISK_SCORE_FACTORS.map(meta => (
          <div key={meta.key} className="score-factor-card">
            <div className="score-factor-card-head">
              <span className={`score-var-pill var-${meta.key}`}>
                <MathFormula tex={meta.tex} />
              </span>
              <strong>{meta.label[language]}</strong>
              <span className="code muted score-range-tag">{meta.rangeLabel}</span>
            </div>
            <p>{meta.description[language]}</p>
          </div>
        ))}
      </div>

      {scoredEvents.length > 0 && (
        <div className="score-matrix-wrap">
          <h3>{zh ? '当前事件打分拆解' : 'Current Event Score Breakdown'}</h3>
          <table className="score-matrix-table">
            <thead>
              <tr>
                <th>{zh ? '事件' : 'Event'}</th>
                <th><MathFormula tex="H" /></th>
                <th><MathFormula tex="C_{\mathrm{event}}" /></th>
                <th><MathFormula tex="T(t)" /></th>
                <th><MathFormula tex="E" /></th>
                <th><MathFormula tex="R(t)" /></th>
              </tr>
            </thead>
            <tbody>
              {scoredEvents.map(event => {
                const bd = event.scoreBreakdown!
                const tone = severity(bd.score)
                return (
                  <tr key={event.id}>
                    <td>
                      <div className="score-matrix-event">
                        <span className="code muted">{event.id}</span>
                        <span>{event.shortLabel?.[language] ?? event.title[language]}</span>
                      </div>
                    </td>
                    <td className="code tnum">{formatFactorValue('H', bd.H.value)}</td>
                    <td className="code tnum">{formatFactorValue('C_event', bd.C_event.value)}</td>
                    <td className="code tnum">{formatFactorValue('T', bd.T.value)}</td>
                    <td className="code tnum">{formatFactorValue('E', bd.E.value)}</td>
                    <td>
                      <Badge tone={tone}>
                        <span className="code tnum">{bd.score}</span>
                        <span className="score-matrix-raw tnum">({bd.rawScore.toFixed(1)})</span>
                      </Badge>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

export function EventScoreBreakdownPanel({
  breakdown,
  language,
  onOpenModel,
}: {
  breakdown: RiskScoreBreakdown
  language: Language
  onOpenModel: () => void
}) {
  const zh = language === 'zh'
  const tone = severity(breakdown.score)
  const eqTex = `${formatFactorValue('H', breakdown.H.value)} \\times ${formatFactorValue('C_event', breakdown.C_event.value)} \\times ${formatFactorValue('T', breakdown.T.value)} \\times ${formatFactorValue('E', breakdown.E.value)} = ${breakdown.rawScore.toFixed(1)} \\rightarrow \\mathbf{${breakdown.score}}`

  return (
    <div className="score-breakdown">
      <div className="score-breakdown-head">
        <strong>{zh ? '评分依据' : 'Score rationale'}</strong>
        <button type="button" className="text-button score-model-link" onClick={onOpenModel}>
          <Calculator size={12} />
          {zh ? '公式说明' : 'Formula'}
        </button>
      </div>

      <div className={`score-eq-bar tone-${tone}`}>
        <MathFormula tex={eqTex} />
      </div>

      <div className="score-factor-list">
        {RISK_SCORE_FACTORS.map(meta => {
          const factor = breakdown[meta.key]
          const pct = Math.round(normalizeFactorRatio(meta.key, factor.value) * 100)
          const baselinePct =
            meta.neutral != null
              ? Math.round(normalizeFactorRatio(meta.key, meta.neutral) * 100)
              : null
          return (
            <div key={meta.key} className="score-factor-row">
              <div className="score-factor-top">
                <span className={`score-var-pill var-${meta.key}`}>
                  <MathFormula tex={meta.tex} />
                </span>
                <span className="score-factor-name">{meta.shortLabel[language]}</span>
                <span className="score-factor-val code tnum">{formatFactorValue(meta.key, factor.value)}</span>
                <span className="score-factor-range code muted">{meta.rangeLabel}</span>
              </div>
              <div className="score-meter">
                <span className={`score-meter-fill var-${meta.key}`} style={{ width: `${pct}%` }} />
                {baselinePct != null && (
                  <i
                    className="score-meter-baseline"
                    style={{ left: `${baselinePct}%` }}
                    title={zh ? '基准 1.00' : 'Baseline 1.00'}
                  />
                )}
              </div>
              <p className="score-factor-rationale">{factor.rationale[language]}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
