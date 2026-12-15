import { pair as p } from '../../i18n'
import type { Language, OntologyEdge } from '../../types'

export interface PropEntry {
  key: string
  label: string
  value: string
}

export interface EdgeSummaryChip extends PropEntry {
  tone?: 'plain' | 'high' | 'critical' | 'good'
}

interface FieldSpec {
  wide?: boolean
  format?: (value: unknown, lang: Language) => string
}

const MODE_LABELS: Record<string, [string, string]> = {
  air: ['空运', 'Air'],
  sea: ['海运', 'Sea'],
  road: ['陆运', 'Road'],
}

const ENUM_LABELS: Record<string, [string, string]> = {
  origin: ['始发口岸', 'Origin'],
  destination: ['目的口岸', 'Destination'],
  via_hub: ['经交付中心', 'Via hub'],
  direct: ['直供', 'Direct'],
  main: ['主干线', 'Main'],
  critical: ['关键', 'Critical'],
  high: ['高', 'High'],
}

const fmtBool = (v: unknown, lang: Language) => (v ? p('是', 'Yes')[lang] : p('否', 'No')[lang])
const fmtNum = (unitZh: string, unitEn: string) => (v: unknown, lang: Language) =>
  `${v} ${lang === 'zh' ? unitZh : unitEn}`
const fmtPct = (v: unknown) => `${Math.round(Number(v) * 100)}%`
const fmtEur = (suffix = '') => (v: unknown) => `€${v}${suffix}`
const fmtEnum = (map: Record<string, [string, string]>) => (v: unknown, lang: Language) =>
  map[String(v)]?.[lang === 'zh' ? 0 : 1] ?? String(v)
const fmtList = (sep = '；') => (v: unknown) =>
  Array.isArray(v) ? v.map(String).filter(Boolean).join(sep) : String(v)

function fmtMembers(v: unknown, lang: Language): string {
  if (!Array.isArray(v)) return String(v)
  return v
    .map(item => {
      if (!item || typeof item !== 'object') return String(item)
      const { name, code, share_2026 } = item as { name?: string; code?: string | null; share_2026?: number }
      const parts = [code, typeof share_2026 === 'number' ? fmtPct(share_2026) : null].filter(Boolean)
      return parts.length ? `${name ?? ''} (${parts.join(', ')})` : (name ?? '')
    })
    .filter(Boolean)
    .join(lang === 'zh' ? '；' : '; ')
}

const NODE_FIELD_SPECS: Record<string, FieldSpec> = {
  capacity_per_week: { format: fmtNum('箱/周', 'boxes/wk') },
  throughput_per_week: { format: fmtNum('箱/周', 'boxes/wk') },
  weekly_demand: { format: fmtNum('箱/周', 'boxes/wk') },
  initial_available_stock: { format: fmtNum('箱', 'boxes') },
  port_role: { format: fmtEnum(ENUM_LABELS) },
  mode: { format: fmtEnum(MODE_LABELS) },
  code: {},
  code_system: {},
  sea_area: {},
  outside_hormuz: { format: fmtBool },
  hub_code: {},
  warehouse_code: {},
  fulfillment: { format: fmtEnum(ENUM_LABELS) },
  fallback_fulfillment: { format: fmtEnum(ENUM_LABELS) },
  fallback_switch: {},
  sku_code: {},
  priority: {},
  unit_price_eur: { format: fmtEur() },
  transfer_price_eur: { format: fmtEur() },
  contains_battery: { format: fmtBool },
  service_type: {},
  kind: {},
  region: {},
  source_id: {},
  profile_ref: {},
  responsibilities: { wide: true, format: fmtList('；') },
  members: { wide: true, format: fmtMembers },
  legacy_ids: { wide: true, format: fmtList(', ') },
  service: { wide: true },
  risk_exposure: { wide: true },
  fallback_trigger: { wide: true },
  note: { wide: true },
}

const SKIP_NODE_KEYS = new Set(['name', 'country', 'city'])

const EDGE_FIELD_SPECS: Record<string, FieldSpec> = {
  mode: { format: fmtEnum(MODE_LABELS) },
  lead_time_weeks: { format: fmtNum('周', 'wks') },
  capacity_per_week: { format: fmtNum('箱/周', 'boxes/wk') },
  transport_cost_eur_per_box: { format: fmtEur('/箱') },
  normal_share_of_hub_inbound: { format: fmtPct },
  surge_capacity_per_week: { format: fmtNum('箱/周', 'boxes/wk') },
  via_chokepoints: { format: fmtList(', ') },
  via_airspace: { format: fmtList(', ') },
  playbook_leg: {},
  tier: { format: fmtEnum(ENUM_LABELS) },
  value_provenance: {},
  on_hand: { format: fmtNum('箱', 'boxes') },
  weekly_demand: { format: fmtNum('箱/周', 'boxes/wk') },
  safety_stock: { format: fmtNum('箱', 'boxes') },
  criticality: { format: fmtEnum(ENUM_LABELS) },
  single_source: { format: fmtBool },
  dependency: {},
  failure_impact: {},
  scope: {},
  source_id: {},
  derived_from: {},
  basis: {},
  note: {},
}

const EDGE_SUMMARY_KEYS: Record<string, string[]> = {
  SUPPLIES: ['mode', 'lead_time_weeks', 'capacity_per_week', 'transport_cost_eur_per_box'],
  STOCKS: ['on_hand', 'weekly_demand', 'safety_stock'],
  DEPENDS_ON: ['criticality', 'single_source', 'dependency'],
  CONTRACTS: ['scope'],
  EXPOSED_TO: ['derived_from'],
  OPERATED_BY: ['note'],
}

function isPresent(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false
  if (Array.isArray(value)) return value.length > 0
  return true
}

function formatValue(key: string, value: unknown, specs: Record<string, FieldSpec>, lang: Language): { label: string; value: string; wide: boolean } {
  const spec = specs[key]
  let formatted: string
  if (spec?.format) {
    formatted = spec.format(value, lang)
  } else if (typeof value === 'boolean') {
    formatted = fmtBool(value, lang)
  } else if (Array.isArray(value)) {
    formatted = value.map(v => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(', ')
  } else if (typeof value === 'object') {
    formatted = JSON.stringify(value)
  } else {
    formatted = String(value)
  }
  return { label: key, value: formatted, wide: Boolean(spec?.wide) || formatted.length > 44 }
}

export function nodeCity(props?: Record<string, unknown>): string | null {
  const city = props?.city
  return typeof city === 'string' && city.trim() ? city.trim() : null
}

export function formatNodeProps(
  props: Record<string, unknown> | undefined,
  lang: Language,
): { compact: PropEntry[]; wide: PropEntry[] } {
  if (!props) return { compact: [], wide: [] }
  const compact: PropEntry[] = []
  const wide: PropEntry[] = []
  const orderedKeys = [
    ...Object.keys(NODE_FIELD_SPECS),
    ...Object.keys(props).filter(k => !(k in NODE_FIELD_SPECS)),
  ]
  for (const key of orderedKeys) {
    if (SKIP_NODE_KEYS.has(key) || !isPresent(props[key])) continue
    const entry = formatValue(key, props[key], NODE_FIELD_SPECS, lang)
    const target = entry.wide ? wide : compact
    target.push({ key, label: entry.label, value: entry.value })
  }
  return { compact, wide }
}

export function formatEdgeProps(
  edge: OntologyEdge,
  lang: Language,
): { summary: EdgeSummaryChip[]; details: PropEntry[] } {
  const props = edge.props ?? {}
  const summaryKeys = EDGE_SUMMARY_KEYS[edge.type] ?? []
  const summarySet = new Set(summaryKeys)
  const summary: EdgeSummaryChip[] = []
  const details: PropEntry[] = []

  for (const key of summaryKeys) {
    if (!isPresent(props[key])) continue
    const entry = formatValue(key, props[key], EDGE_FIELD_SPECS, lang)
    let tone: EdgeSummaryChip['tone'] = 'plain'
    if (key === 'criticality') tone = props[key] === 'critical' ? 'critical' : 'high'
    if (key === 'single_source' && props[key] === true) tone = 'critical'
    summary.push({ key, label: entry.label, value: entry.value, tone })
  }

  const detailKeys = [
    ...Object.keys(EDGE_FIELD_SPECS).filter(k => !summarySet.has(k)),
    ...Object.keys(props).filter(k => !(k in EDGE_FIELD_SPECS) && !summarySet.has(k)),
  ]
  for (const key of detailKeys) {
    if (!isPresent(props[key])) continue
    const entry = formatValue(key, props[key], EDGE_FIELD_SPECS, lang)
    details.push({ key, label: entry.label, value: entry.value })
  }

  return { summary, details }
}
