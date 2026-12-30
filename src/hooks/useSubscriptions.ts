import { useState } from 'react'
import fallbackSubscriptions from '../../data/mock/risk/subscriptions.json'
import scenarioBundle from '../generated/scenarioBundle.json'
import type { Subscription } from '../services/keywordFilter'

const bundle = scenarioBundle as {
  subscriptions?: Subscription[]
  subscriptionsRevision?: string
}
const defaults: Subscription[] = Array.isArray(bundle.subscriptions)
  ? bundle.subscriptions
  : (fallbackSubscriptions as Subscription[])
const key = 'resilflow:subscriptions:' + (bundle.subscriptionsRevision ?? 'default')
const criticalKey = 'resilflow:subscriptions:includeCritical'

export function readSavedSubscriptions(): Subscription[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    const terms = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim())
    if (
      Array.isArray(saved) &&
      saved.every(
        (r) =>
          r &&
          typeof r.name === 'string' &&
          typeof r.id === 'string' &&
          typeof r.enabled === 'boolean' &&
          Array.isArray(r.groups) &&
          r.groups.every(terms) &&
          terms(r.exclude),
      )
    )
      return saved
  } catch {
    /* Storage can be disabled in private sessions. */
  }
  return defaults
}

export function readIncludeCritical(): boolean {
  try {
    const saved = localStorage.getItem(criticalKey)
    if (saved === 'false') return false
    if (saved === 'true') return true
  } catch {
    /* Storage can be disabled in private sessions. */
  }
  return true
}

export function useSubscriptions() {
  const [rules, setRules] = useState(readSavedSubscriptions)
  const [includeCritical, setIncludeCriticalState] = useState(readIncludeCritical)
  const [storageError, setStorageError] = useState(false)
  const isModified = JSON.stringify(rules) !== JSON.stringify(defaults) || !includeCritical

  function update(next: Subscription[]) {
    setRules(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }

  function setIncludeCritical(next: boolean) {
    setIncludeCriticalState(next)
    try {
      localStorage.setItem(criticalKey, String(next))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }

  function reset() {
    setRules(defaults)
    setIncludeCriticalState(true)
    try {
      localStorage.removeItem(key)
      localStorage.removeItem(criticalKey)
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }

  return { rules, includeCritical, update, setIncludeCritical, reset, isModified, storageError }
}
