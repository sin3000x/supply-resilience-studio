import { normalizeParamOverrides } from '../generated/router/params.mjs'
import type { RouteParamOverrides } from '../map/types'

const storageKey = 'resilflow.routeParams.v2'
const listeners = new Set<() => void>()

function readOverrides(): RouteParamOverrides {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    return normalizeParamOverrides(saved)
  } catch {
    // Storage may be unavailable or contain invalid JSON.
  }
  return {}
}

let overrides = readOverrides()

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const getRouteParamOverrides = () => overrides

export function setRouteParamOverrides(next: RouteParamOverrides) {
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)))
  const serialized = JSON.stringify(sorted)
  if (serialized === JSON.stringify(overrides)) return
  overrides = sorted
  try {
    if (Object.keys(sorted).length) localStorage.setItem(storageKey, serialized)
    else localStorage.removeItem(storageKey)
  } catch {
    // Keep in-memory changes usable when storage is disabled.
  }
  listeners.forEach((listener) => listener())
}
