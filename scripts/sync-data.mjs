import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLaneGeometries } from './build-lane-geometries.mjs';

const studio = fileURLToPath(new URL('..', import.meta.url));
const routerRoot = resolve(process.env.MULTIMODAL_ROUTER_DIR || join(studio, '..', 'multimodal-router'));
const runtimeCompiled = join(routerRoot, 'var/compiled');
const baselineCompiled = join(routerRoot, 'data/compiled');
const explicitCompiled = process.env.MULTIMODAL_COMPILED_DIR ? resolve(process.env.MULTIMODAL_COMPILED_DIR) : null;
const compiled = explicitCompiled
  ?? (existsSync(join(runtimeCompiled, 'graph.json')) ? runtimeCompiled : baselineCompiled);
const output = join(studio, 'public/data');
const generated = join(studio, 'src/generated');
const graphFile = join(compiled, 'graph.json');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const data = join(studio, 'data');
const official = join(data, 'official');
const internal = join(data, 'internal');
const anchorBytes = readFileSync(join(official, 'anchors.json'));
const regionBytes = readFileSync(join(official, 'regions.json'));
const countries = readFileSync(join(official, 'countries.geojson'));
const siteBytes = readFileSync(join(internal, 'sites.json'));
const laneBytes = readFileSync(join(internal, 'lanes.json'));
const customAnchorFile = join(internal, 'custom-anchors.json');
const customAnchorBytes = existsSync(customAnchorFile) ? readFileSync(customAnchorFile) : Buffer.alloc(0);
const localized = (name, id) => ({ zh: name?.zh || name?.en || id, en: name?.en || name?.zh || id });

function resolveMirofishInputs(rootDir) {
  const defaultDir = join(rootDir, 'data/demo/mirofish');
  const localDir = join(defaultDir, 'local');
  const candidateDirs = [
    process.env.MIROFISH_DATA_DIR ? resolve(process.env.MIROFISH_DATA_DIR) : null,
    existsSync(localDir) ? localDir : null,
    defaultDir,
  ].filter(Boolean);

  const classifyMirofishJson = (obj) => {
    if (!obj || typeof obj !== 'object') return null;
    if (Array.isArray(obj.items) && typeof obj.fictional === 'boolean' && !obj.graph && !obj.profiles) return 'evidence';
    if (obj.graph && Array.isArray(obj.graph.nodes) && Array.isArray(obj.graph.edges) && obj.ontology) return 'graph';
    if (Array.isArray(obj.profiles) && typeof obj.snapshot_id === 'string' && typeof obj.graph_fingerprint === 'string') return 'snapshot';
    return null;
  };

  const resolved = {
    evidence: process.env.MIROFISH_EVIDENCE_FILE ? resolve(process.env.MIROFISH_EVIDENCE_FILE) : null,
    graph: process.env.MIROFISH_GRAPH_FILE ? resolve(process.env.MIROFISH_GRAPH_FILE) : null,
    snapshot: process.env.MIROFISH_SNAPSHOT_FILE ? resolve(process.env.MIROFISH_SNAPSHOT_FILE) : null,
    overlay: process.env.MIROFISH_OVERLAY_FILE ? resolve(process.env.MIROFISH_OVERLAY_FILE) : null,
  };

  for (const dir of candidateDirs) {
    if (!existsSync(dir)) continue;
    if (!resolved.overlay) {
      const overlayCandidate = join(dir, 'studio-overlay.json');
      if (existsSync(overlayCandidate)) resolved.overlay = overlayCandidate;
    }
    if (resolved.evidence && resolved.graph && resolved.snapshot) continue;
    const files = readdirSync(dir)
      .filter((name) => name.endsWith('.json') && name !== 'studio-overlay.json' && name !== 'manifest.json')
      .map((name) => {
        const fullPath = join(dir, name);
        return { fullPath, mtimeMs: statSync(fullPath).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const { fullPath } of files) {
      try {
        const parsed = JSON.parse(readFileSync(fullPath, 'utf8'));
        const role = classifyMirofishJson(parsed);
        if (role && !resolved[role]) resolved[role] = fullPath;
      } catch {
        // Ignore malformed JSON files during discovery
      }
    }
  }

  for (const role of ['evidence', 'graph', 'snapshot']) {
    if (!resolved[role] || !existsSync(resolved[role])) {
      throw new Error(`Missing MiroFish ${role} JSON. Place it in data/demo/mirofish/local/ or set MIROFISH_DATA_DIR / MIROFISH_${role.toUpperCase()}_FILE.`);
    }
  }

  return {
    evidencePath: resolved.evidence,
    graphPath: resolved.graph,
    snapshotPath: resolved.snapshot,
    overlayPath: resolved.overlay,
    evidenceBytes: readFileSync(resolved.evidence),
    graphBytes: readFileSync(resolved.graph),
    snapshotBytes: readFileSync(resolved.snapshot),
    overlayBytes: resolved.overlay && existsSync(resolved.overlay) ? readFileSync(resolved.overlay) : Buffer.from('{}'),
  };
}

const mirofish = resolveMirofishInputs(studio);

const hash = createHash('sha256');
for (const bytes of [
  readFileSync(fileURLToPath(import.meta.url)),
  readFileSync(fileURLToPath(new URL('./build-lane-geometries.mjs', import.meta.url))),
  readFileSync(graphFile),
  anchorBytes, regionBytes, countries, siteBytes, laneBytes, customAnchorBytes,
  mirofish.evidenceBytes, mirofish.graphBytes, mirofish.snapshotBytes, mirofish.overlayBytes,
]) {
  hash.update(createHash('sha256').update(bytes).digest());
}
const revision = hash.digest('hex');
const indexFile = join(output, 'index.json');
const bundleFile = join(generated, 'referenceBundle.json');
const mirofishBundleFile = join(generated, 'mirofishBundle.json');
if (existsSync(indexFile) && existsSync(bundleFile) && existsSync(mirofishBundleFile)) {
  const index = readJson(indexFile);
  if (index.revision === revision && index.files.every(file => existsSync(join(output, file)))) {
    console.log('Router map assets already synchronized.');
    process.exit(0);
  }
}

const anchorsById = new Map(JSON.parse(anchorBytes).map(anchor => [anchor.id, anchor]));
for (const anchor of JSON.parse(customAnchorBytes.toString('utf8').trim() || '[]')) {
  anchorsById.set(anchor.id, anchor);
}
const anchors = [...anchorsById.values()];
const regions = JSON.parse(regionBytes);
const sites = JSON.parse(siteBytes);
const lanes = JSON.parse(laneBytes);

const graph = readJson(graphFile);
const files = [];
function writeAsset(file, value) {
  const target = join(output, file);
  writeAtomic(target, typeof value === 'string' ? value : JSON.stringify(value));
  files.push(file);
}
function writeAtomic(file, content) {
  mkdirSync(resolve(file, '..'), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, content);
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

writeAtomic(bundleFile, JSON.stringify({
  meta: { source: 'studio-local-data', totalAnchors: anchors.length, totalLanes: lanes.length, verifiedLanes: lanes.filter(lane => lane.basis === 'verified').length },
  anchors: Object.fromEntries(anchors.map(({ id, kind, name, lon, lat, region, codes }) => [id, { id, kind, name: localized(name, id), lon: lon ?? null, lat: lat ?? null, region: region ?? null, codes: codes ?? {} }])),
  lanes,
  sites: sites.map(({ id, anchor, name, granularity }) => ({ id, anchor, name: localized(name, id), granularity })),
  regions: regions.map(({ id, name }) => ({ id, name: localized(name, id) })),
}));

const evidenceJson = JSON.parse(mirofish.evidenceBytes.toString('utf8'));
const graphJson = JSON.parse(mirofish.graphBytes.toString('utf8'));
const snapshotJson = JSON.parse(mirofish.snapshotBytes.toString('utf8'));
const overlayJson = JSON.parse(mirofish.overlayBytes.toString('utf8') || '{}');

// Non-fatal alignment checks for intranet MiroFish 3-JSON integration
const graphNodeIds = new Set((graphJson.graph?.nodes ?? []).map((n) => n.id));
const evidenceItemIds = new Set((evidenceJson.items ?? []).map((item) => item.evidence_id));
const pkgPrefix = `embedded_${(graphJson.profile_evidence_package?.sha256 ?? '').slice(0, 20)}_`;
for (const profile of snapshotJson.profiles ?? []) {
  if (!graphNodeIds.has(profile.node_id)) {
    console.warn(`[MiroFish alignment warning] profile.node_id "${profile.node_id}" not found in graph.nodes`);
  }
  for (const ref of profile.evidence_refs ?? []) {
    const evId = pkgPrefix !== 'embedded__' && ref.startsWith(pkgPrefix) ? ref.slice(pkgPrefix.length) : ref;
    if (!evidenceItemIds.has(evId)) {
      console.warn(`[MiroFish alignment warning] evidence_ref "${ref}" (resolved "${evId}") not found in evidence.items`);
    }
  }
}
console.log(`MiroFish dataset: evidence=${mirofish.evidencePath}, graph=${mirofish.graphPath}, snapshot=${mirofish.snapshotPath}`);

writeAtomic(mirofishBundleFile, JSON.stringify({
  evidence: evidenceJson,
  graph: graphJson,
  snapshot: snapshotJson,
  overlay: overlayJson,
}));
writeAsset('mirofish/evidence.json', evidenceJson);
writeAsset('mirofish/graph.json', graphJson);
writeAsset('mirofish/snapshot.json', snapshotJson);
writeAsset('mirofish/studio-overlay.json', overlayJson);
rmSync(join(generated, 'worldGeo.json'), { force: true });
writeAsset('countries.geojson', countries.toString('utf8'));
// Remove the route assets generated by older Studio versions.
rmSync(join(output, 'precomputed.json'), { force: true });
rmSync(join(output, 'routes'), { recursive: true, force: true });

const byId = new Map(graph.nodes.map(node => [node.id, node]));
const gatewayTypes = new Map();
const landDegrees = new Map();
for (const node of graph.nodes) {
  if (['border', 'rail_border'].includes(node.type)) gatewayTypes.set(node.id, 'land');
  if (node.type === 'ferry_port' || (node.type === 'port' && (node.isCuratedPort || node.isHub))) gatewayTypes.set(node.id, 'water');
}
for (const [from, to] of graph.airnet.edges) {
  const a = byId.get(from)?.country;
  const b = byId.get(to)?.country;
  if (a && b && a !== b) {
    gatewayTypes.set(from, 'air');
    gatewayTypes.set(to, 'air');
  }
}
const land = graph.landEdges.flatMap(({ from, to, mode, corridor, distanceKm, coords }) => {
  const endpoints = [byId.get(from), byId.get(to)];
  const line = coords?.length >= 2 ? coords : endpoints.map(node => [node?.lon, node?.lat]);
  if (!line.every(point => point.every(Number.isFinite))) return [];
  for (const id of [from, to]) landDegrees.set(id, (landDegrees.get(id) ?? 0) + 1);
  return [{ mode, from, to, corridor, distanceKm, coords: line }];
});

const drawable = graph.nodes.filter(node => node.type !== 'country' && Number.isFinite(node.lon) && Number.isFinite(node.lat));
const airspaces = drawable.filter(node => node.type === 'airspace').map(({ id, refId, name_zh, name_en, lon, lat, polygons, boxes }) =>
  ({ id, refId, name_zh, name_en, lon, lat, polygons, boxes }));
writeAsset('graph/links-airspace.json', airspaces);
writeAsset('graph/nodes.json', {
  graphVersion: graph.graphVersion,
  nodes: drawable.map(node => {
    const { id, refId, refIds, legacyIds, type, code, codeStandard, functions, name_zh, name_en, country, region, lon, lat, aliases, isHub, major, portTier, airportSize, routeCount, snapDistanceKm, roadSnapKm, marnetVertexId, roadVertexId, curated, isMajor } = node;
    return { id, refId, refIds, legacyIds, type, code, codeStandard, functions, name_zh, name_en, country, region, lon, lat, aliases, isHub, major, portTier, airportSize, routeCount, snapDistanceKm, roadSnapKm,
      marnetVertexId, roadVertexId, gatewayType: gatewayTypes.get(id), featured: Boolean(curated || isMajor || major),
      hasMarnet: Number.isInteger(marnetVertexId), hasRoadnet: Number.isInteger(roadVertexId),
      landDegree: landDegrees.get(id) };
  }),
});
writeAsset('graph/links-sea.json', graph.marnet.edges.map(({ coords, u, v, distanceKm, passage }) => ({ mode: 'sea', coords, vertexFrom: u, vertexTo: v, distanceKm, passage })));
writeAsset('graph/links-air.json', graph.airnet.edges);
writeAsset('graph/links-land.json', land);
writeAsset('graph/links-road.json', graph.roadnet.edges.map(({ coords, u, v, distanceKm }) => ({ mode: 'road', coords, vertexFrom: u, vertexTo: v, distanceKm })));
writeAsset('graph/links-fir.json', graph.firs);

const laneGeometries = buildLaneGeometries(lanes, anchorsById, graph, sites);
writeAsset('lane-geometries.json', laneGeometries);
console.log(`Precomputed geometries for ${Object.keys(laneGeometries).length} lane paths.`);

writeAtomic(indexFile, JSON.stringify({ revision, graphVersion: graph.graphVersion, files }));
console.log(`Synchronized map assets for router graph ${graph.graphVersion} (${drawable.length} nodes).`);
