import fs from 'node:fs';
import path from 'node:path';

const REF_DIR = process.env.SUPPLY_REF_DIR || '/Users/jeremy/Developer/supply-network-reference/dist';
const RADAR_DIR = '/Users/jeremy/Developer/supply-chain-risk-radar/data';
const OUT_DIR = path.resolve(process.cwd(), 'src/data');

fs.mkdirSync(OUT_DIR, { recursive: true });

// 1. Copy simplified countries.geojson
const countriesGeo = fs.readFileSync(path.join(REF_DIR, 'geo/countries.geojson'), 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'worldGeo.json'), countriesGeo);

// 2. Load reference datasets
const anchors = JSON.parse(fs.readFileSync(path.join(REF_DIR, 'anchors.json'), 'utf8'));
const lanes = JSON.parse(fs.readFileSync(path.join(REF_DIR, 'lanes.json'), 'utf8'));
const sites = JSON.parse(fs.readFileSync(path.join(REF_DIR, 'sites.json'), 'utf8'));
const regions = JSON.parse(fs.readFileSync(path.join(REF_DIR, 'regions.json'), 'utf8'));
const watchlist = JSON.parse(fs.readFileSync(path.join(REF_DIR, 'watchlist.json'), 'utf8'));
const newsSources = JSON.parse(fs.readFileSync(path.join(RADAR_DIR, 'news-sources.json'), 'utf8'));

const anchorMap = new Map(anchors.map((a) => [a.id, a]));

// Filter lanes exposed to Middle East / Red Sea / Suez / Hormuz / ME Airspace
const crisisAnchors = new Set([
  'chokepoint:strait-of-hormuz',
  'chokepoint:bab-el-mandeb',
  'chokepoint:suez-canal',
  'sea:red-sea',
  'airspace:middle-east',
  'port:AEJEA',
  'port:SAJED',
  'port:SADMM',
]);

const relevantLanes = lanes.filter((lane) =>
  Object.values(lane.modes || {}).some((modeData) =>
    Object.keys(modeData.anchor_exposure || {}).some((id) => crisisAnchors.has(id))
  )
);

// Collect all anchor IDs referenced by relevantLanes, sites, and crisis chokepoints
const neededAnchorIds = new Set([
  ...crisisAnchors,
  'port:AEFJR',
  'port:OMSLL',
  'port:TRMER',
  'port:CNYTN',
  'port:CNSHK',
  'port:NLRTM',
  'port:EGPSD',
  'chokepoint:cape-of-good-hope',
  'chokepoint:strait-of-malacca',
  'chokepoint:singapore-strait',
  'chokepoint:strait-of-gibraltar',
  'airport:SZX',
  'airport:HKG',
  'airport:CAN',
  'airport:DXB',
  'airport:DOH',
  'airport:RUH',
  'airport:IST',
  'airport:AMS',
  'airport:LHR',
  'city:CNSNZ',
  'city:HKHKG',
  'city:CNGGZ',
  'city:CNDGG',
  'city:AEDXB',
  'city:SARUH',
  'city:NLAMS',
  'city:GBLON',
  'city:PLWAW',
  'city:TRIST',
  'city:EGCAI',
  'city:QADOH',
  'city:KWKWI',
  'city:OMMCT',
]);

for (const s of sites) {
  if (s.anchor) neededAnchorIds.add(s.anchor);
}
for (const l of relevantLanes) {
  for (const modeData of Object.values(l.modes || {})) {
    for (const id of Object.keys(modeData.anchor_exposure || {})) {
      neededAnchorIds.add(id);
    }
    for (const p of modeData.paths || []) {
      for (const id of p.anchors || []) {
        neededAnchorIds.add(id);
      }
    }
  }
}

const compactAnchors = {};
for (const id of neededAnchorIds) {
  const a = anchorMap.get(id);
  if (a) {
    compactAnchors[id] = {
      id: a.id,
      kind: a.kind,
      name: a.name,
      region: a.region || null,
      countries: a.countries || (a.country ? [a.country] : []),
      lon: typeof a.lon === 'number' ? a.lon : null,
      lat: typeof a.lat === 'number' ? a.lat : null,
      codes: a.codes || {},
      basis: a.basis || 'reference',
    };
  }
}

// Compact lanes
const compactLanes = relevantLanes.map((l) => {
  const modes = {};
  for (const [mode, mData] of Object.entries(l.modes || {})) {
    modes[mode] = {
      confidence: mData.confidence,
      anchor_exposure: mData.anchor_exposure || {},
      paths: (mData.paths || []).slice(0, 4).map((p) => ({
        id: p.id,
        role: p.role,
        anchors: p.anchors,
      })),
    };
  }
  return {
    id: l.id,
    origin: l.origin,
    destination: l.destination,
    basis: l.basis,
    modes,
  };
});

// Watchlist summary for crisis anchors
const compactWatchlist = watchlist
  .filter((w) => crisisAnchors.has(w.anchor_id) || w.kind === 'chokepoint' || w.kind === 'airspace')
  .map((w) => ({
    anchor_id: w.anchor_id,
    kind: w.kind,
    name: w.name,
    region: w.region,
    lane_count: w.lane_count,
    lane_mode_exposure: w.lane_mode_exposure,
    critical_lanes: (w.critical_lanes || []).slice(0, 12),
  }));

const bundle = {
  meta: {
    source: 'supply-network-reference v1.5.1',
    extractedAt: '2026-12-08T00:00:00Z',
    totalAnchors: Object.keys(compactAnchors).length,
    totalLanes: compactLanes.length,
    verifiedLanes: compactLanes.filter((l) => l.basis === 'verified').length,
  },
  regions,
  sites,
  anchors: compactAnchors,
  lanes: compactLanes,
  watchlist: compactWatchlist,
  newsSources,
};

fs.writeFileSync(path.join(OUT_DIR, 'referenceBundle.json'), JSON.stringify(bundle, null, 2));
console.log('Extracted referenceBundle.json:', bundle.meta);
