import { useEffect, useState } from 'react'
import type { PredictionFeed } from '../contracts/predictions'

export function usePredictionFeed(enabled: boolean) {
  const [feed, setFeed] = useState<PredictionFeed>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let busy = false
    async function update() {
      if (busy) return
      busy = true
      setLoading(true)
      try {
        const res = await fetch('/api/prediction-markets', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(32000)]),
        })
        if (!res.ok) throw Error()
        const data: PredictionFeed = await res.json()
        if (!Array.isArray(data.quotes)) throw Error()
        if (!controller.signal.aborted) {
          setFeed(data)
          setError(false)
        }
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        busy = false
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void update()
    const timer = setInterval(() => {
      if (!document.hidden) void update()
    }, 65000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [enabled, revision])
  return { feed, loading, error, refresh: () => setRevision((r) => r + 1) }
}
