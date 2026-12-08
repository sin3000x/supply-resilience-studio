import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const studio = fileURLToPath(new URL('..', import.meta.url));
const routerRoot = resolve(process.env.MULTIMODAL_ROUTER_DIR || join(studio, '..', 'multimodal-router'));
const compiled = resolve(process.env.MULTIMODAL_COMPILED_DIR || join(routerRoot, 'data/compiled'));
const { buildCohortPairsFromRef } =
  await import(pathToFileURL(join(routerRoot, 'src/lib/supply-ref.mjs')).href);
const { createRouter, VALID_MODES } = await import(pathToFileURL(join(routerRoot, 'src/engine/router.mjs')).href);
const output = join(studio, 'public/data');
const generated = join(studio, 'src/data/generated');
const graphFile = join(compiled, 'graph.json');
const snapshotFile = join(compiled, 'precomputed.json');
const scenarioFile = join(routerRoot, 'data/curated/precompute-scenarios.json');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const referenceVersion = '1.5.1';
const referenceCandidates = process.env.SUPPLY_REF_DIR ? [resolve(process.env.SUPPLY_REF_DIR)] : [
  join(routerRoot, 'data/supply-network-reference'),
  join(routerRoot, '..', 'supply-network-reference', 'dist'),
];
const referenceDir = referenceCandidates.find(dir => {
  const file = join(dir, 'manifest.json');
  return existsSync(file) && readJson(file).version === referenceVersion;
});
if (!referenceDir) throw new Error(`Set SUPPLY_REF_DIR to the built supply-network-reference v${referenceVersion} directory.`);
const manifest = readJson(join(referenceDir, 'manifest.json'));
const routerCountries = join(routerRoot, 'data/supply-network-reference/geo/countries.geojson');
const countriesFile = existsSync(routerCountries) ? routerCountries : join(referenceDir, 'geo/countries.geojson');
if (!existsSync(countriesFile)) throw new Error('Missing countries.geojson. Install the reference topology pack.');
function readReference(file) {
  const bytes = readFileSync(join(referenceDir, file));
  const expected = manifest.files[file];
  if (expected?.bytes !== bytes.length || expected.sha256 !== createHash('sha256').update(bytes).digest('hex')) {
    throw new Error(`${file} does not match the supply-network-reference manifest`);
  }
  return JSON.parse(bytes);
}
const anchors = readReference('anchors.json');
const lanes = readReference('lanes.json');
const sites = readReference('sites.json');
const regions = readReference('regions.json');
const localized = (name, id) => ({ zh: name?.zh || name?.en || id, en: name?.en || name?.zh || id });

const hash = createHash('sha256');
for (const file of [fileURLToPath(import.meta.url), graphFile, snapshotFile, scenarioFile, countriesFile]) {
  hash.update(readFileSync(file));
}
for (const file of readdirSync(join(routerRoot, 'src'), { recursive: true }).sort()) {
  if (file.endsWith('.mjs')) hash.update(readFileSync(join(routerRoot, 'src', file)));
}
hash.update(JSON.stringify([manifest, anchors, lanes, sites, regions]));
const revision = hash.digest('hex');
const indexFile = join(output, 'index.json');
const bundleFile = join(generated, 'referenceBundle.json');
if (existsSync(indexFile) && existsSync(bundleFile)) {
  const index = readJson(indexFile);
  if (index.revision === revision && index.files.every(file => existsSync(join(output, file)))) {
    console.log('Router assets already synchronized.');
    process.exit(0);
  }
}

const graph = readJson(graphFile);
const snapshot = readJson(snapshotFile);
if (graph.graphVersion !== snapshot.graphVersion) {
  throw new Error(`Graph ${graph.graphVersion} and snapshot ${snapshot.graphVersion} differ in ${compiled}`);
}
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
  meta: { source: `supply-network-reference v${manifest.version}`, totalAnchors: anchors.length, totalLanes: lanes.length, verifiedLanes: lanes.filter(lane => lane.basis === 'verified').length },
  anchors: Object.fromEntries(anchors.map(({ id, kind, name, lon, lat, region, codes }) => [id, { id, kind, name: localized(name, id), lon: lon ?? null, lat: lat ?? null, region: region ?? null, codes: codes ?? {} }])),
  lanes: lanes.map(({ id, origin, destination, basis, modes }) => ({
    id, origin, destination, basis: basis ?? "reference",
    modes: Object.fromEntries(Object.entries(modes).map(([mode, { confidence, anchor_exposure, paths }]) =>
      [mode, { confidence, anchor_exposure, paths: paths.map(({ id, role, anchors }) => ({ id, role, anchors })) }])),
  })),
  sites: sites.map(({ id, anchor }) => ({ id, anchor })),
  regions: regions.map(({ id, name }) => ({ id, name: localized(name, id) })),
}));
rmSync(join(generated, 'worldGeo.json'), { force: true });
writeAsset('countries.geojson', readFileSync(countriesFile, 'utf8'));
writeAsset('precomputed.json', snapshot);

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
      landDegree: landDegrees.get(id), affectedLaneCount: snapshot.chokepointIndex[id]?.affectedLaneCount };
  }),
});
writeAsset('graph/links-sea.json', graph.marnet.edges.map(({ coords, u, v, distanceKm, passage }) => ({ mode: 'sea', coords, vertexFrom: u, vertexTo: v, distanceKm, passage })));
writeAsset('graph/links-air.json', graph.airnet.edges);
writeAsset('graph/links-land.json', land);
writeAsset('graph/links-road.json', graph.roadnet.edges.map(({ coords, u, v, distanceKm }) => ({ mode: 'road', coords, vertexFrom: u, vertexTo: v, distanceKm })));
writeAsset('graph/links-fir.json', graph.firs);

const router = createRouter(graph);
const pairs = [
  ...snapshot.riskRadarSnapshot.lanes,
  ...buildCohortPairsFromRef(sites, lanes, anchors),
];
const scenarios = new Map();
function addScenario(ids) {
  const avoid = [...new Set(ids)].sort();
  scenarios.set(avoid.join(','), avoid);
}
for (const scenario of readJson(scenarioFile).scenarios) addScenario(scenario.avoid);
for (const id of ['CP_BAB', 'CP_SUEZ', 'AS_MIDEAST', 'AS_GULF', 'AS_RUSSIA']) addScenario([id]);
// Cover the combinations derived from Studio’s Hormuz, Red Sea and Middle East airspace events.
const disruptions = [['CP_HORMUZ'], ['CP_SUEZ', 'CP_BAB'], ['AS_MIDEAST']];
for (let bits = 0; bits < 1 << disruptions.length; bits++) {
  addScenario(disruptions.flatMap((ids, index) => bits & (1 << index) ? ids : []));
}
const routeFiles = {};
for (const pair of pairs) {
  const from = router.resolveNode(pair.origin_city)?.id;
  const to = router.resolveNode(pair.dest_city)?.id;
  if (!from || !to || from === to || routeFiles[`${from}>${to}`]) continue;
  const pool = [];
  const routeIndex = new Map();
  const comparisons = {};
  function intern(routes) {
    return routes.map(({ routeId, deltaDays, costMultiplier, ...route }) => {
      const identity = JSON.stringify(route);
      if (!routeIndex.has(identity)) {
        routeIndex.set(identity, pool.length);
        pool.push({ ...route, routeId: `${from}>${to}|${route.mode}|${pool.length + 1}` });
      }
      return routeIndex.get(identity);
    });
  }
  for (const [key, avoid] of scenarios) {
    const comparison = router.compareDisruption({ from, to, modes: [...VALID_MODES], avoid, maxRoutes: 12, includeGeometry: true });
    comparisons[key] = {
      avoid: comparison.avoid, affected: intern(comparison.affected),
      baseline: intern(comparison.baseline), alternatives: intern(comparison.alternatives),
      landSubstitutions: intern(comparison.landSubstitutions), impactSummary: comparison.impactSummary,
    };
  }
  const file = `routes/${encodeURIComponent(from)}_${encodeURIComponent(to)}.json`;
  writeAsset(file, { pool, comparisons });
  routeFiles[`${from}>${to}`] = file;
}
writeAtomic(indexFile, JSON.stringify({ revision, graphVersion: graph.graphVersion, files, routeFiles, coupled: graph.chokepoints.coupledPassages }));
console.log(`Synchronized router ${graph.graphVersion}\x20(${Object.keys(routeFiles).length} OD snapshots, ${drawable.length} nodes).`);
