import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadEnv } from 'vite'

function dataSource(env, key) {
  const source = env[key]?.trim() ?? 'mock'
  if (source !== 'local' && source !== 'mock') throw new Error(`${key} must be local or mock`)
  return source
}

// Node-only configuration. Never serialize the environment or proxy targets to the browser.
export function loadStudioConfig(root, mode = 'development') {
  const env = loadEnv(mode, root, [
    'MULTIMODAL_',
    'http_proxy', 'https_proxy', 'no_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY',
    'MIROFISH_',
    'RISK_SOURCE',
    'CATALOG_SOURCE',
    'SCENARIO_SOURCE',
    'VITE_',
  ])
  return resolveStudioConfig(root, env)
}

export function resolveStudioConfig(root, env) {
  const router = resolve(root, env.MULTIMODAL_ROUTER_DIR || '../multimodal-router')
  const compiled = env.MULTIMODAL_COMPILED_DIR
    ? resolve(root, env.MULTIMODAL_COMPILED_DIR)
    : join(router, existsSync(join(router, 'var/compiled/graph.json')) ? 'var/compiled' : 'data/compiled')

  const obsolete = Object.keys(env).filter((key) => /^MIROFISH_(DATA_DIR|.*_FILE)$/.test(key))
  if (obsolete.length)
    throw new Error(`Remove ${obsolete.join(', ')} and migrate files per data/MIGRATION.md`)

  const sources = {
    catalog: dataSource(env, 'CATALOG_SOURCE'),
    risk: dataSource(env, 'RISK_SOURCE'),
    scenario: dataSource(env, 'SCENARIO_SOURCE'),
    mirofish: dataSource(env, 'MIROFISH_DATA_SOURCE'),
  }
  const data = join(root, 'data')
  const catalog = join(data, sources.catalog, 'catalog')
  const risk = join(data, sources.risk, 'risk')
  const gateway = env.VITE_MIROFISH_BASE_URL?.trim()
  const catalogSource = env.VITE_MIROFISH_CATALOG_SOURCE?.trim() || (gateway ? 'gateway' : 'files')
  if (!['gateway', 'files'].includes(catalogSource))
    throw new Error('VITE_MIROFISH_CATALOG_SOURCE must be files or gateway')
  if (catalogSource === 'gateway' && !gateway)
    throw new Error('Gateway catalog requires VITE_MIROFISH_BASE_URL')
  return {
    env,
    sources,
    mirofishDir: join(data, sources.mirofish, 'mirofish'),
    router,
    compiled,
    catalogSource,
    routerTarget: env.MULTIMODAL_ROUTER_URL?.trim() || 'http://127.0.0.1:4180',
    agentTarget: env.MIROFISH_AGENT_URL?.trim(),
    files: {
      lanes: join(catalog, 'lanes.json'),
      sites: join(catalog, 'sites.json'),
      customAnchors: join(catalog, 'custom-anchors.json'),
      watchlist: join(risk, 'watchlist.json'),
      sources: join(risk, 'newsSources.json'),
      subscriptions: existsSync(join(risk, 'subscriptions.json'))
        ? join(risk, 'subscriptions.json')
        : join(data, 'mock', 'risk', 'subscriptions.json'),
      scenario: join(data, sources.scenario, 'scenario.json'),
    },
  }
}
