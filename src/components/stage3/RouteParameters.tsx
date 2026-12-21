import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { translator } from '../../i18n'
import {
  multimodalDataService,
  setRouteParamOverrides,
  useMapResource,
  useRouteParamOverrides,
} from '../../services/multimodalDataService'
import type { RouteParam } from '../../map/types'
import { Badge, Modal } from '../ui'
import './route-calculations.css'

const MODE_NAMES: Record<string, string> = { sea: '海运', air: '空运', rail: '铁路', road: '公路' }

export function RouteParameters() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="button" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={15} />
        计算逻辑与参数
      </button>
      {open && <ParameterPanel close={() => setOpen(false)} />}
    </>
  )
}

function ParameterPanel({ close }: { close: () => void }) {
  const overrides = useRouteParamOverrides()
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(overrides).map(([key, value]) => [key, String(value)])),
  )
  const result = useMapResource(multimodalDataService.params)
  const model = result?.data
  const next: Record<string, number> = {}
  const errors = new Map<string, string>()
  for (const group of model?.groups ?? []) {
    for (const p of group.params) {
      if (!p.adjustable) continue
      const value = Number(draft[p.key] ?? p.default)
      if (draft[p.key] === '' || !Number.isFinite(value) || value < p.min || value > p.max) {
        errors.set(p.key, `${p.label}须在 ${p.min} 至 ${p.max} 之间`)
      } else if (value !== p.default) next[p.key] = value
    }
  }
  const count = Object.keys(next).length
  const renderParam = (p: RouteParam) => (
    <div className={`route-param ${p.key in next ? 'changed' : ''}`} key={p.key}>
      <div className="route-param-info">
        <strong>{p.label}</strong>
        {p.adjustable && (
          <span className="muted">
            {' '}
            · 默认 {p.default} {p.unit}
          </span>
        )}
        {p.description && <p className="muted">{p.description}</p>}
        {errors.has(p.key) && <p className="param-error">{errors.get(p.key)}</p>}
      </div>
      <div className="route-param-control">
        {p.adjustable ? (
          <>
            <input
              aria-label={p.label}
              type="number"
              step="any"
              min={p.min}
              max={p.max}
              required
              aria-invalid={errors.has(p.key)}
              value={draft[p.key] ?? p.default}
              onChange={(event) => setDraft({ ...draft, [p.key]: event.target.value })}
            />
            <span>{p.unit}</span>
            <button
              className="text-button"
              disabled={!(p.key in next) && !errors.has(p.key)}
              onClick={() => setDraft({ ...draft, [p.key]: String(p.default) })}
            >
              恢复
            </button>
          </>
        ) : (
          <strong>
            {p.default} {p.unit}
          </strong>
        )}
      </div>
    </div>
  )
  return (
    <Modal title="计算逻辑与参数" t={translator('zh')} close={close}>
      {model ? (
        <>
          <div className="route-params">
            <div className="route-formulas">
              {model.formulas.map((f) => (
                <div key={f.id}>
                  <strong>{f.label}</strong>
                  <div>
                    {f.cost && '时效 = '}
                    {f.days}
                    {f.cost && <div>成本 = {f.cost}</div>}
                  </div>
                </div>
              ))}
              <strong>{model.costUnit}</strong>
            </div>
            {model.groups.map((group) => {
              const changed = group.params.filter((p) => p.key in next).length
              return (
                <details key={group.id} open>
                  <summary>
                    {group.label}{' '}
                    {changed > 0 && <Badge tone="guarded">已修改 {changed} 项</Badge>}
                  </summary>
                  <p className="muted">{group.description}</p>
                  {group.id === 'mode' ? (
                    [...new Set(group.params.map((p) => p.key.split('.')[1]))].map((mode) => (
                      <div className="route-mode-block" key={mode}>
                        <div className="route-mode-title">
                          <i style={{ background: `var(--map-${mode})` }} />
                          {MODE_NAMES[mode] ?? mode}
                        </div>
                        <div className="route-param-grid">
                          {group.params.filter((p) => p.key.split('.')[1] === mode).map(renderParam)}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="route-param-grid">{group.params.map(renderParam)}</div>
                  )}
                </details>
              )
            })}
          </div>
          <div className="route-param-actions">
            <strong>已修改 {count} 项</strong>
            <button className="text-button" onClick={() => setDraft({})}>
              全部恢复默认
            </button>
            <span className="param-error" role="alert">
              {errors.values().next().value}
            </span>
            <button
              className="button primary"
              disabled={errors.size > 0}
              onClick={() => {
                setRouteParamOverrides(next)
                close()
              }}
            >
              应用参数
            </button>
          </div>
        </>
      ) : result?.error ? (
        <div>
          参数加载失败，请检查路由服务后重新打开。
          {Object.keys(overrides).length > 0 && (
            <button
              className="text-button"
              onClick={() => {
                setRouteParamOverrides({})
                close()
              }}
            >
              全部恢复默认
            </button>
          )}
        </div>
      ) : (
        '正在加载参数…'
      )}
    </Modal>
  )
}
