import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readBusinessFile, resolveMirofishInputs } from './read-data.mjs'
import { projectEventGraph } from '../src/contracts/mirofishDataset.mjs'

export function studioBundles(studio, { sources: selected, files: inputs, mirofishDir }) {
  const data = join(studio, 'data')
  const official = join(data, 'official')

  const anchorBytes = readFileSync(join(official, 'anchors.json'))
  const regionBytes = readFileSync(join(official, 'regions.json'))

  const { sites, lanes, customAnchors, watchlist, sources, subscriptions, scenario } = Object.fromEntries(
    Object.entries(inputs).map(([role, path]) => [role, readBusinessFile(role, path)]),
  )
  const subscriptionsRevision = createHash('sha256')
    .update(JSON.stringify(subscriptions))
    .digest('hex')
    .slice(0, 8)
  const laneRevision = createHash('sha256')
    .update(JSON.stringify([selected.catalog, sites, lanes, customAnchors]))
    .digest('hex')
    .slice(0, 16)
  const localized = (name, id) => ({ zh: name?.zh || name?.en || id, en: name?.en || name?.zh || id })

  const { input: mirofish } = resolveMirofishInputs(mirofishDir, selected.mirofish)
  const eventGraph = projectEventGraph(mirofish.graph.graph)
  const scenarioBundle = JSON.stringify({
    scenario: {
      avoidanceIds: scenario.avoidanceIds,
      topLanes: scenario.topLanes,
      strategies: scenario.strategies,
    },
    evidence: mirofish.evidence,
    eventGraph,
    watchlist,
    sources,
    subscriptions,
    subscriptionsRevision,
  })
  const anchorsById = new Map(JSON.parse(anchorBytes).map((anchor) => [anchor.id, anchor]))
  for (const anchor of customAnchors) {
    anchorsById.set(anchor.id, anchor)
  }
  const anchors = [...anchorsById.values()]
  const regions = JSON.parse(regionBytes)

  const referenceBundle = JSON.stringify({
    meta: { source: selected.catalog, laneRevision, totalAnchors: anchors.length, totalLanes: lanes.length },
    anchors: Object.fromEntries(
      anchors.map(({ id, kind, name, lon, lat, region, codes }) => [
        id,
        {
          id,
          kind,
          name: localized(name, id),
          lon: lon ?? null,
          lat: lat ?? null,
          region: region ?? null,
          codes: codes ?? {},
        },
      ]),
    ),
    lanes,
    sites: sites.map(({ id, anchor, name, granularity }) => ({
      id,
      anchor,
      name: localized(name, id),
      granularity,
    })),
    regions: regions.map(({ id, name }) => ({ id, name: localized(name, id) })),
  })
  return { referenceBundle, scenarioBundle, lanes, sites, anchorsById, mirofish }
}

// Match Router identifiers without loading the full graph in the event list.
export function withRouterNodes(referenceBundle, nodes) {
  const bundle = JSON.parse(referenceBundle)
  const ids = new Set(nodes.flatMap(node =>
    [node.id, node.refId, ...(node.refIds ?? []), ...(node.legacyIds ?? [])]))
  bundle.avoidableAnchors = Object.keys(bundle.anchors).filter(id => ids.has(id))
  return JSON.stringify(bundle)
}
