import { MODEL_VERSION } from '../generated/router/params.mjs'
import { clientConfig } from '../app/config'
import type { CompareData, GraphNode, RouteModelParams, RouteQuery, RoutesData } from '../map/types'
import { getRouteParamOverrides } from '../services/routeParams'
import type { MultimodalProvider } from '../contracts/routing'

async function routerJson<T>(path: string, options: RequestInit): Promise<T> {
  const response = await fetch(`${clientConfig.routerBase}${path}`, options)
  if (!response.ok) {
    const error = await response.json().catch(() => undefined)
    throw new Error(`multimodal-router (HTTP ${response.status})${error?.error ? `: ${error.error}` : ''}`)
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('multimodal-router: expected a JSON response')
  }
  const data = await response.json()
  const version = data.meta?.modelVersion ?? data.modelVersion
  if (version && version !== MODEL_VERSION) {
    throw new Error('Router 与 Studio 计价版本不一致，请同步 Router 代码并重新构建 Studio')
  }
  return data
}

// Each endpoint owns its in-flight requests, even when the payloads are identical.
function routeRequest<T>(path: string) {
  const pending = new Map<string, Promise<T>>()
  return ({ from, to, modes, avoid, via, segmentModes }: RouteQuery): Promise<T> => {
    if (!modes.length) return Promise.reject(new Error('Select at least one transport mode'))
    const requestModes =
      modes.includes('sea') && modes.includes('air') ? [...new Set([...modes, 'sea-air'])] : modes
    const overrides = getRouteParamOverrides()
    const params = Object.keys(overrides).length ? overrides : undefined
    const body = JSON.stringify({
      from,
      to,
      modes: requestModes,
      avoid,
      via,
      segmentModes,
      params,
      maxRoutes: 12,
      includeGeometry: true,
    })
    const existing = pending.get(body)
    if (existing) return existing
    const request = routerJson<T>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    }).finally(() => pending.delete(body))
    pending.set(body, request)
    return request
  }
}

export const routerApi: Pick<MultimodalProvider, 'searchNodes' | 'params' | 'routes' | 'compare'> = {
  async searchNodes(query, { endpoint, type }, signal) {
    const params = new URLSearchParams({ q: query, limit: '8' })
    if (endpoint) params.set('endpoint', '1')
    if (type) params.set('type', type)
    const { nodes } = await routerJson<{ nodes: GraphNode[] }>(`/v1/nodes?${params}`, { signal })
    return nodes
  },
  params: () => routerJson<RouteModelParams>('/v1/model/params', {}),
  routes: routeRequest<RoutesData>('/v1/routes'),
  compare: routeRequest<CompareData>('/v1/routes/compare'),
}
