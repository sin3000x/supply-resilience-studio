import { anchors } from './scenarioCatalog'
import type { CalculationItem, GraphNode, MapLeg, Route, RouteBreakdown, RouteModelParams, RouteParamOverrides } from '../map/types'

const GCC_COUNTRIES = new Set(['AE', 'SA', 'QA', 'KW', 'BH', 'OM'])

const DEFAULT_COST_VALUES: Record<string, number> = {
  'mode.sea.speedKmh': 35,
  'mode.sea.fixedDwellDays': 3.5,
  'mode.sea.costPer1000Km': 1.0,
  'mode.sea.baseCost': 1.5,
  'mode.air.speedKmh': 820,
  'mode.air.fixedDwellDays': 1.2,
  'mode.air.costPer1000Km': 14.0,
  'mode.air.baseCost': 4.0,
  'mode.rail.speedKmh': 45,
  'mode.rail.fixedDwellDays': 2.5,
  'mode.rail.costPer1000Km': 3.2,
  'mode.rail.baseCost': 2.0,
  'mode.road.speedKmh': 55,
  'mode.road.fixedDwellDays': 0.35,
  'mode.road.costPer1000Km': 4.5,
  'mode.road.baseCost': 0.4,
  'border.cnhk.days': 0.35,
  'border.cnhk.cost': 0.4,
  'border.gcc.days': 0.65,
  'border.gcc.cost': 0.85,
  'border.default.days': 1.15,
  'border.default.cost': 1.45,
  'transfer.dwellDays': 0.8,
  'transfer.costIndex': 1.5,
}

const LOCAL_PROFILE = {
  speedKmh: 40,
  fixedDwellDays: 0.3,
  costPer1000Km: 2.0,
  baseCost: 0.3,
}

const FIXED_LABELS: Record<string, string> = {
  sea: '港务与清关',
  air: '货站与清关',
  rail: '场站作业',
  road: '装卸作业',
}

function buildEffectiveParams(
  params?: RouteModelParams,
  overrides?: RouteParamOverrides,
): Record<string, number> {
  const merged: Record<string, number> = { ...DEFAULT_COST_VALUES }
  if (params?.groups) {
    for (const group of params.groups) {
      for (const param of group.params) {
        if (Number.isFinite(param.default)) merged[param.key] = param.default
      }
    }
  }
  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (Number.isFinite(value)) merged[key] = value
    }
  }
  return merged
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad
  const dLon = (b[0] - a[0]) * rad
  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const h = sinLat * sinLat + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * sinLon * sinLon
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function resolveCountry(id: string, nodesById: ReadonlyMap<string, GraphNode>): string | undefined {
  const direct = nodesById.get(id)?.country
  if (direct && /^[A-Z]{2}$/.test(direct)) return direct
  const anchor = Object.hasOwn(anchors, id) ? anchors[id] : undefined
  const unlocode = typeof anchor?.codes?.unlocode === 'string' ? anchor.codes.unlocode : undefined
  if (unlocode && unlocode.length >= 2 && /^[A-Z]{2}/.test(unlocode)) return unlocode.slice(0, 2)
  const match = /^(?:city|port|airport|terminal|rail-terminal|border|country):([A-Z]{2})/.exec(id)
  if (match) return match[1]
  if (/^[A-Z]{2}[A-Z0-9]{3}$/.test(id)) return id.slice(0, 2)
  return undefined
}

function borderPenalty(
  fromCountry: string | undefined,
  toCountry: string | undefined,
  effective: Record<string, number>,
): { days: number; cost: number; types: string[] } {
  if (!fromCountry || !toCountry || fromCountry === toCountry) {
    return { days: 0, cost: 0, types: [] }
  }
  let type = 'default'
  if ([fromCountry, toCountry].sort().join('-') === 'CN-HK') type = 'cnhk'
  else if (GCC_COUNTRIES.has(fromCountry) && GCC_COUNTRIES.has(toCountry)) type = 'gcc'
  return {
    days: effective[`border.${type}.days`] ?? DEFAULT_COST_VALUES[`border.${type}.days`],
    cost: effective[`border.${type}.cost`] ?? DEFAULT_COST_VALUES[`border.${type}.cost`],
    types: [type],
  }
}

function sumItems(items: CalculationItem[]): number {
  return items.reduce((total, item) => total + item.value, 0)
}

export function legDistance(leg: MapLeg): number {
  if (Number.isFinite(leg.distanceKm) && (leg.distanceKm ?? 0) >= 0) return +(leg.distanceKm as number).toFixed(1)
  if (!leg.geometry || leg.geometry.length < 2) return 0
  let total = 0
  for (let i = 1; i < leg.geometry.length; i++) {
    total += haversineKm(leg.geometry[i - 1], leg.geometry[i])
  }
  return +total.toFixed(1)
}

export function scoreBusinessLegs(
  legs: MapLeg[],
  params?: RouteModelParams,
  overrides?: RouteParamOverrides,
  nodesById: ReadonlyMap<string, GraphNode> = new Map(),
): Route['metrics'] {
  const effective = buildEffectiveParams(params, overrides)
  const details: RouteBreakdown['legs'] = []
  let totalDist = 0
  let totalDays = 0
  let totalCost = 0
  let mainLegIndex = 0
  let prevMainMode: string | null = null

  const fixedItem = (label: string, key: string): CalculationItem => {
    const value = effective[key] ?? DEFAULT_COST_VALUES[key] ?? 0
    return { label, value, expr: String(value), params: [key] }
  }

  for (const leg of legs) {
    const isDrayage = leg.kind === 'drayage' || leg.kind === 'distribution'
    const isMain = leg.kind !== 'drayage'
    const isTransfer = isMain && mainLegIndex > 0
    const prevModeForLeg = prevMainMode
    if (isMain) {
      mainLegIndex++
      prevMainMode = leg.mode
    }

    const isLocal = !isDrayage && leg.mode === 'local'
    const effectiveMode = isDrayage
      ? 'road'
      : isLocal
        ? 'local'
        : leg.mode === 'sea' || leg.mode === 'air' || leg.mode === 'rail' || leg.mode === 'road'
          ? leg.mode
          : 'road'

    const speed = isLocal ? LOCAL_PROFILE.speedKmh : effective[`mode.${effectiveMode}.speedKmh`]
    const rate = isLocal ? LOCAL_PROFILE.costPer1000Km : effective[`mode.${effectiveMode}.costPer1000Km`]
    const dist = Math.max(0, legDistance(leg))

    const travel: CalculationItem = {
      label: '运输时间',
      value: dist / speed / 24,
      expr: `${dist} km ÷ ${speed} km/h ÷ 24`,
      params: isLocal ? [] : [`mode.${effectiveMode}.speedKmh`],
    }
    const mileage: CalculationItem[] = [
      {
        label: '里程成本',
        value: (dist / 1000) * rate,
        expr: `${dist} km ÷ 1000 × ${rate}`,
        params: isLocal ? [] : [`mode.${effectiveMode}.costPer1000Km`],
      },
    ]

    const dwell: CalculationItem[] = []
    const fixed: CalculationItem[] = []
    const addPair = (label: string, daysKey: string, costKey: string) => {
      dwell.push(fixedItem(label, daysKey))
      fixed.push(fixedItem(label, costKey))
    }

    if (isDrayage) {
      addPair('短驳作业', 'mode.road.fixedDwellDays', 'mode.road.baseCost')
    } else if (isTransfer && prevModeForLeg && prevModeForLeg !== effectiveMode) {
      addPair('联运换装', 'transfer.dwellDays', 'transfer.costIndex')
    } else if (isTransfer && effectiveMode === 'air' && prevModeForLeg === 'air') {
      addPair('空运中转', 'transfer.dwellDays', 'transfer.costIndex')
    } else if (isLocal) {
      dwell.push({
        label: '本地配送',
        value: LOCAL_PROFILE.fixedDwellDays,
        expr: String(LOCAL_PROFILE.fixedDwellDays),
        params: [],
      })
      fixed.push({
        label: '本地配送',
        value: LOCAL_PROFILE.baseCost,
        expr: String(LOCAL_PROFILE.baseCost),
        params: [],
      })
    } else {
      addPair(
        FIXED_LABELS[effectiveMode] ?? '固定作业',
        `mode.${effectiveMode}.fixedDwellDays`,
        `mode.${effectiveMode}.baseCost`,
      )
    }

    let days = travel.value + sumItems(dwell)
    let cost = sumItems(mileage) + sumItems(fixed)
    const dayItems: CalculationItem[] = [travel, ...dwell]
    const costItems: CalculationItem[] = [...mileage, ...fixed]

    if (isDrayage || effectiveMode === 'road') {
      const bp = borderPenalty(
        resolveCountry(leg.from, nodesById),
        resolveCountry(leg.to, nodesById),
        effective,
      )
      if (bp.types.length > 0) {
        days += bp.days
        cost += bp.cost
        dayItems.push({
          label: '跨境清关',
          value: bp.days,
          expr: bp.types.map((type) => String(effective[`border.${type}.days`])).join(' + '),
          params: bp.types.map((type) => `border.${type}.days`),
        })
        costItems.push({
          label: '跨境清关',
          value: bp.cost,
          expr: bp.types.map((type) => String(effective[`border.${type}.cost`])).join(' + '),
          params: bp.types.map((type) => `border.${type}.cost`),
        })
      }
    }

    const subtotal = {
      distanceKm: +dist.toFixed(1),
      transitDays: +days.toFixed(2),
      costIndex: +cost.toFixed(2),
    }

    details.push({
      from: leg.fromName || leg.from,
      to: leg.toName || leg.to,
      mode: leg.mode,
      kind: leg.kind,
      distanceKm: subtotal.distanceKm,
      days: dayItems,
      cost: costItems,
      subtotal,
    })
    totalDist += subtotal.distanceKm
    totalDays += subtotal.transitDays
    totalCost += subtotal.costIndex
  }

  const transferCount = Math.max(0, mainLegIndex - 1)
  return {
    distanceKm: +totalDist.toFixed(1),
    transitDays: +totalDays.toFixed(1),
    costIndex: +totalCost.toFixed(2),
    transferCount,
    breakdown: { legs: details },
  }
}
