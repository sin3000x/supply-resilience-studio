import { useState } from 'react'
import { Calculator } from 'lucide-react'
import { translator } from '../../i18n'
import { modeTitle } from '../../map/mode-labels'
import type { CompareRoute } from '../../map/types'
import { routeTitle } from '../../services/routeDecisions'
import { Modal } from '../ui'

const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6 }).format

export function RouteCalculation({ route }: { route: CompareRoute }) {
  const [open, setOpen] = useState(false)
  const { breakdown, transitDays, costIndex } = route.metrics
  if (!breakdown) return null
  return (
    <div onClick={(event) => event.stopPropagation()}>
      <button
        className="text-button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Calculator size={14} />
        计算明细
      </button>
      {open && (
        <Modal title={`计算明细 · ${routeTitle(route).zh}`} t={translator('zh')} close={() => setOpen(false)}>
          <div className="route-calculation">
            {breakdown.legs.map((leg, index) => (
              <section key={index}>
                <h3>
                  {index + 1}. {leg.from}
                  {leg.kind !== 'transfer' && ` → ${leg.to}`} · {modeTitle(leg.mode, 'zh')}
                  {leg.kind === 'transfer' ? '换装' : ` · ${format(leg.distanceKm)} km`}
                </h3>
                {(['days', 'cost'] as const).map((field) => (
                  <div className="calc-group" key={field}>
                    <strong>{field === 'days' ? '天数' : '成本指数'}</strong>
                    <div>
                      {leg[field].map((item, i) => (
                        <div className="calc-item" key={i}>
                          <span>{item.label}</span>
                          <span className="muted">{item.expr}</span>
                          <strong>{format(item.value)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="calc-total">
                  小计　{format(leg.subtotal.transitDays)} 天 · 成本指数 {format(leg.subtotal.costIndex)}
                </div>
              </section>
            ))}
            {breakdown.roundingDays !== undefined && <p>分段舍入差　{format(breakdown.roundingDays)} 天</p>}
          </div>
          <strong className="calc-total">
            合计　{transitDays} 天 · 成本指数 {costIndex}
          </strong>
          <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
            估算值仅用于方案横向对比，实际时效与费用以 LSP 及清关资源确认为准。
          </p>
        </Modal>
      )}
    </div>
  )
}
