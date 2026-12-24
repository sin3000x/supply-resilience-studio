/**
 * Precompute real geographic geometries for every path in data/internal/lanes.json
 * using the local multimodal-router compiled graph (marnet vertices/edges, nodes).
 *
 * Output is keyed by path.id:
 *   Record<string, PrecomputedLaneRoute>
 */

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function roundCoord(value) {
  return Math.round(value * 10000) / 10000;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function haversineKm(a, b) {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function toUnitVector([lon, lat]) {
  const phi = lat * DEG_TO_RAD;
  const lam = lon * DEG_TO_RAD;
  const cosPhi = Math.cos(phi);
  return [cosPhi * Math.cos(lam), cosPhi * Math.sin(lam), Math.sin(phi)];
}

function toLonLat([x, y, z]) {
  const hyp = Math.hypot(x, y);
  return [roundCoord(Math.atan2(y, x) * RAD_TO_DEG), roundCoord(Math.atan2(z, hyp) * RAD_TO_DEG)];
}

function greatCircleArc(a, b, steps = 20) {
  const v0 = toUnitVector(a);
  const v1 = toUnitVector(b);
  const dot = Math.max(-1, Math.min(1, v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2]));
  const omega = Math.acos(dot);
  if (omega < 1e-6) return [[roundCoord(a[0]), roundCoord(a[1])], [roundCoord(b[0]), roundCoord(b[1])]];
  const sinOmega = Math.sin(omega);
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const w0 = Math.sin((1 - t) * omega) / sinOmega;
    const w1 = Math.sin(t * omega) / sinOmega;
    points.push(toLonLat([w0 * v0[0] + w1 * v1[0], w0 * v0[1] + w1 * v1[1], w0 * v0[2] + w1 * v1[2]]));
  }
  return points;
}

function schematicCurve(a, b, bow = 0.14, steps = 14) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return [[roundCoord(a[0]), roundCoord(a[1])], [roundCoord(b[0]), roundCoord(b[1])]];
  // Perpendicular unit normal; always bow slightly north/counter-clockwise for visual separation
  const nx = -dy / len;
  const ny = dx / len;
  const cx = (a[0] + b[0]) / 2 + nx * len * bow;
  const cy = (a[1] + b[1]) / 2 + ny * len * bow;
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    points.push([
      roundCoord(u * u * a[0] + 2 * u * t * cx + t * t * b[0]),
      roundCoord(u * u * a[1] + 2 * u * t * cy + t * t * b[1]),
    ]);
  }
  return points;
}

function dedupeCoords(coords) {
  const out = [];
  for (const pt of coords) {
    const rounded = [roundCoord(pt[0]), roundCoord(pt[1])];
    const prev = out[out.length - 1];
    if (!prev || Math.abs(prev[0] - rounded[0]) > 1e-5 || Math.abs(prev[1] - rounded[1]) > 1e-5) {
      out.push(rounded);
    }
  }
  return out;
}

class MinHeap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(node, dist) {
    this.items.push({ node, dist });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].dist <= this.items[i].dist) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }
  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length) {
      this.items[0] = last;
      let i = 0;
      const n = this.items.length;
      while (true) {
        let s = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && this.items[l].dist < this.items[s].dist) s = l;
        if (r < n && this.items[r].dist < this.items[s].dist) s = r;
        if (s === i) break;
        [this.items[i], this.items[s]] = [this.items[s], this.items[i]];
        i = s;
      }
    }
    return top;
  }
}

const SKIP_KINDS = new Set(['country', 'sea', 'airspace', 'chokepoint']);
const LAND_BRIDGE_PAIRS = new Set([
  'port:AEFJR>port:AEJEA',
  'port:AEKLF>port:AEJEA',
  'port:AEJEA>port:AEFJR',
  'port:AEJEA>port:AEKLF',
]);
const SEA_CHOKEPOINT_ORDER = new Set([
  'chokepoint:cape-of-good-hope',
  'chokepoint:strait-of-gibraltar',
  'chokepoint:suez-canal',
  'chokepoint:strait-of-hormuz',
  'chokepoint:bab-el-mandeb',
]);

export function buildLaneGeometries(lanes, anchorsById, graph, sites = []) {
  const siteById = new Map(sites.map(site => [site.id, site]));
  // Build node lookup (by id, refId, refIds, legacyIds)
  const graphNodeById = new Map();
  const refToGraphNode = new Map();
  for (const node of graph.nodes ?? []) {
    graphNodeById.set(node.id, node);
    refToGraphNode.set(node.id, node);
    for (const rid of node.refIds ?? (node.refId ? [node.refId] : [])) {
      if (!refToGraphNode.has(rid)) refToGraphNode.set(rid, node);
    }
    for (const lid of node.legacyIds ?? []) {
      if (!refToGraphNode.has(lid)) refToGraphNode.set(lid, node);
    }
  }

  // Build marnet adjacency list
  const vertices = graph.marnet?.vertices ?? [];
  const adj = Array.from({ length: vertices.length }, () => []);
  for (const edge of graph.marnet?.edges ?? []) {
    const { u, v, distanceKm, coords, passage } = edge;
    if (!Number.isInteger(u) || !Number.isInteger(v)) continue;
    const line = Array.isArray(coords) && coords.length >= 2
      ? coords
      : [[vertices[u].lon, vertices[u].lat], [vertices[v].lon, vertices[v].lat]];
    adj[u].push({ to: v, distanceKm, coords: line, passage: passage ?? null });
    adj[v].push({ to: u, distanceKm, coords: [...line].reverse(), passage: passage ?? null });
  }

  const nearestVertexCache = new Map();
  function nearestMarnetVertex(lon, lat) {
    const key = `${roundCoord(lon)},${roundCoord(lat)}`;
    if (nearestVertexCache.has(key)) return nearestVertexCache.get(key);
    let bestId = -1;
    let bestDist = Infinity;
    const target = [lon, lat];
    for (const v of vertices) {
      const d = haversineKm(target, [v.lon, v.lat]);
      if (d < bestDist) {
        bestDist = d;
        bestId = v.id;
      }
    }
    nearestVertexCache.set(key, bestId);
    return bestId;
  }

  const seaCache = new Map();
  function shortestSeaPath(fromV, toV) {
    if (fromV === toV) return { coords: [[roundCoord(vertices[fromV].lon), roundCoord(vertices[fromV].lat)]], distanceKm: 0 };
    const key = `${fromV}>${toV}`;
    if (seaCache.has(key)) return seaCache.get(key);

    const n = vertices.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prevNode = new Int32Array(n).fill(-1);
    const prevEdge = new Int32Array(n).fill(-1);
    dist[fromV] = 0;
    const heap = new MinHeap();
    heap.push(fromV, 0);

    while (heap.size > 0) {
      const { node: u, dist: d } = heap.pop();
      if (d > dist[u]) continue;
      if (u === toV) break;
      const edges = adj[u];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const nd = d + e.distanceKm;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prevNode[e.to] = u;
          prevEdge[e.to] = i;
          heap.push(e.to, nd);
        }
      }
    }

    if (!Number.isFinite(dist[toV])) {
      throw new Error(`Disconnected marnet vertices: ${fromV} -> ${toV}`);
    }

    const segments = [];
    let cur = toV;
    while (cur !== fromV) {
      const p = prevNode[cur];
      const ei = prevEdge[cur];
      segments.push(adj[p][ei].coords);
      cur = p;
    }
    segments.reverse();
    const coords = dedupeCoords(segments.flat());
    const result = { coords, distanceKm: round1(dist[toV]) };
    seaCache.set(key, result);
    return result;
  }

  // Build roadnet adjacency list
  const roadVertices = graph.roadnet?.vertices ?? [];
  const roadAdj = Array.from({ length: roadVertices.length }, () => []);
  for (const edge of graph.roadnet?.edges ?? []) {
    const { u, v, distanceKm, coords } = edge;
    if (!Number.isInteger(u) || !Number.isInteger(v)) continue;
    const line = Array.isArray(coords) && coords.length >= 2
      ? coords
      : [[roadVertices[u].lon, roadVertices[u].lat], [roadVertices[v].lon, roadVertices[v].lat]];
    roadAdj[u].push({ to: v, distanceKm, coords: line });
    roadAdj[v].push({ to: u, distanceKm, coords: [...line].reverse() });
  }

  const nearestRoadVertexCache = new Map();
  function nearestRoadVertex(lon, lat, maxKm = 90) {
    const key = `${roundCoord(lon)},${roundCoord(lat)},${maxKm}`;
    if (nearestRoadVertexCache.has(key)) return nearestRoadVertexCache.get(key);
    let bestId = null;
    let bestDist = Infinity;
    const target = [lon, lat];
    for (const v of roadVertices) {
      const d = haversineKm(target, [v.lon, v.lat]);
      if (d <= maxKm && d < bestDist) {
        bestDist = d;
        bestId = v.id;
      }
    }
    nearestRoadVertexCache.set(key, bestId);
    return bestId;
  }

  const roadCache = new Map();
  function shortestRoadPath(fromV, toV) {
    if (fromV == null || toV == null || fromV === toV) return null;
    if (fromV < 0 || fromV >= roadVertices.length || toV < 0 || toV >= roadVertices.length) return null;
    if (roadVertices[fromV]?.comp !== roadVertices[toV]?.comp) return null;
    const key = `${fromV}>${toV}`;
    if (roadCache.has(key)) return roadCache.get(key);

    const n = roadVertices.length;
    const dist = new Float64Array(n).fill(Infinity);
    const closed = new Uint8Array(n);
    const prevNode = new Int32Array(n).fill(-1);
    const prevEdge = new Int32Array(n).fill(-1);
    const endCoord = [roadVertices[toV].lon, roadVertices[toV].lat];
    dist[fromV] = 0;
    const heap = new MinHeap();
    heap.push(fromV, haversineKm([roadVertices[fromV].lon, roadVertices[fromV].lat], endCoord));

    while (heap.size > 0) {
      const { node: u } = heap.pop();
      if (closed[u]) continue;
      closed[u] = 1;
      if (u === toV) break;
      const gU = dist[u];
      const edges = roadAdj[u];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (closed[e.to]) continue;
        const nd = gU + e.distanceKm;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prevNode[e.to] = u;
          prevEdge[e.to] = i;
          heap.push(e.to, nd + haversineKm([roadVertices[e.to].lon, roadVertices[e.to].lat], endCoord));
        }
      }
    }

    if (!Number.isFinite(dist[toV])) {
      roadCache.set(key, null);
      return null;
    }

    const segments = [];
    let cur = toV;
    while (cur !== fromV) {
      const p = prevNode[cur];
      const ei = prevEdge[cur];
      segments.push(roadAdj[p][ei].coords);
      cur = p;
    }
    segments.reverse();
    const coords = dedupeCoords(segments.flat());
    const result = { coords, distanceKm: round1(dist[toV]) };
    roadCache.set(key, result);
    return result;
  }

  function resolveStop(anchorId) {
    const anchor = anchorsById.get(anchorId);
    const gNode = refToGraphNode.get(anchorId)
      ?? (anchorId === 'terminal:HKHKG-HIT' ? refToGraphNode.get('port:HKHKG') ?? graphNodeById.get('HKHKG') : undefined);
    const lon = anchor?.lon ?? gNode?.lon;
    const lat = anchor?.lat ?? gNode?.lat;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    const code = anchor?.codes?.unlocode ?? anchor?.codes?.iata ?? gNode?.code;
    const name_zh = anchor?.name?.zh || gNode?.name_zh || anchor?.name?.en || gNode?.name_en || anchorId;
    const name_en = anchor?.name?.en || gNode?.name_en || anchor?.name?.zh || gNode?.name_zh || anchorId;
    return {
      anchorId,
      kind: anchor?.kind ?? gNode?.type ?? 'city',
      id: gNode?.id ?? anchorId,
      type: gNode?.type ?? anchor?.kind ?? 'city',
      code,
      name_zh,
      name_en,
      lon: roundCoord(lon),
      lat: roundCoord(lat),
      marnetVertexId: Number.isInteger(gNode?.marnetVertexId) ? gNode.marnetVertexId : null,
      roadVertexId: Number.isInteger(gNode?.roadVertexId) ? gNode.roadVertexId : null,
    };
  }

  function resolveSeaVertex(stop) {
    if (Number.isInteger(stop.marnetVertexId)) return stop.marnetVertexId;
    return nearestMarnetVertex(stop.lon, stop.lat);
  }

  function resolveRoadVertex(stop) {
    if (Number.isInteger(stop.roadVertexId) && stop.roadVertexId >= 0 && stop.roadVertexId < roadVertices.length) {
      return stop.roadVertexId;
    }
    return nearestRoadVertex(stop.lon, stop.lat, 90);
  }

  function legTransitDays(leg) {
    const km = leg.distanceKm ?? 0;
    if (leg.kind === 'distribution') return km / (55 * 24) + 1.0;
    if (leg.mode === 'sea') return km / (33 * 24) + 1.2;
    if (leg.mode === 'air') return km / (800 * 24) + 0.8;
    if (leg.mode === 'rail') return km / (45 * 24) + 1.5;
    return km / (55 * 24) + 0.3;
  }

  const output = {};
  for (const lane of lanes) {
    const destSite = siteById.get(lane.destination);
    for (const [mode, modeData] of Object.entries(lane.modes ?? {})) {
      for (const path of modeData.paths ?? []) {
        const stops = [];
        const betweenChokepoints = [];
        const chokepoints = [];
        const seenChokepoints = new Set();
        let pendingChokepoints = [];

        for (const anchorId of path.anchors ?? []) {
          const anchor = anchorsById.get(anchorId);
          if (anchorId.startsWith('chokepoint:')) {
            pendingChokepoints.push(anchorId);
            if (!seenChokepoints.has(anchorId) && anchor && Number.isFinite(anchor.lon) && Number.isFinite(anchor.lat)) {
              seenChokepoints.add(anchorId);
              const gNode = refToGraphNode.get(anchorId);
              chokepoints.push({
                id: gNode?.id ?? anchorId,
                name_zh: anchor.name?.zh || gNode?.name_zh || anchorId,
                name_en: anchor.name?.en || gNode?.name_en || anchorId,
                lon: roundCoord(anchor.lon),
                lat: roundCoord(anchor.lat),
              });
            }
            continue;
          }
          const kind = anchor?.kind ?? anchorId.split(':')[0];
          if (SKIP_KINDS.has(kind)) continue;
          const stop = resolveStop(anchorId);
          if (!stop) continue;
          if (destSite?.granularity === 'country' && destSite?.name && anchorId === destSite.anchor) {
            stop.name_zh = destSite.name.zh || stop.name_zh;
            stop.name_en = destSite.name.en || stop.name_en;
          }
          if (stops.length && stops[stops.length - 1].anchorId === stop.anchorId) {
            pendingChokepoints = [];
            continue;
          }
          if (stops.length) betweenChokepoints.push(pendingChokepoints);
          pendingChokepoints = [];
          stops.push(stop);
        }

        const legs = [];
        for (let i = 1; i < stops.length; i++) {
          const from = stops[i - 1];
          const to = stops[i];
          const intermediates = betweenChokepoints[i - 1] ?? [];
          const fromPt = [from.lon, from.lat];
          const toPt = [to.lon, to.lat];
          const isPortOrTerminal = (s) => s.kind === 'port' || s.kind === 'terminal';
          const isDubaiDistribution = from.anchorId === 'city:AEDXB' && to.kind === 'city';
          const isLandBridge = LAND_BRIDGE_PAIRS.has(`${from.anchorId}>${to.anchorId}`);

          if (isDubaiDistribution) {
            const distKm = round1(haversineKm(fromPt, toPt) * 1.15);
            legs.push({
              kind: 'distribution',
              mode: 'road',
              from: from.id,
              to: to.id,
              fromName: from.name_zh,
              toName: to.name_zh,
              distanceKm: distKm,
              geometry: schematicCurve(fromPt, toPt, 0.14, 14),
              schematicArrow: true,
            });
          } else if (isPortOrTerminal(from) && isPortOrTerminal(to) && !isLandBridge) {
            const viaVs = [resolveSeaVertex(from)];
            for (const cpId of intermediates) {
              if (!SEA_CHOKEPOINT_ORDER.has(cpId)) continue;
              const cpAnchor = anchorsById.get(cpId);
              if (cpAnchor && Number.isFinite(cpAnchor.lon) && Number.isFinite(cpAnchor.lat)) {
                viaVs.push(nearestMarnetVertex(cpAnchor.lon, cpAnchor.lat));
              }
            }
            viaVs.push(resolveSeaVertex(to));

            const coords = [];
            let distanceKm = 0;
            for (let k = 1; k < viaVs.length; k++) {
              const seg = shortestSeaPath(viaVs[k - 1], viaVs[k]);
              distanceKm += seg.distanceKm;
              coords.push(...seg.coords);
            }
            const cleanCoords = dedupeCoords([fromPt, ...coords, toPt]);
            legs.push({
              kind: 'trunk',
              mode: 'sea',
              from: from.id,
              to: to.id,
              fromName: from.name_zh,
              toName: to.name_zh,
              distanceKm: round1(distanceKm),
              geometry: cleanCoords,
            });
          } else if (from.kind === 'airport' && to.kind === 'airport') {
            legs.push({
              kind: 'trunk',
              mode: 'air',
              from: from.id,
              to: to.id,
              fromName: from.name_zh,
              toName: to.name_zh,
              distanceKm: round1(haversineKm(fromPt, toPt)),
              geometry: greatCircleArc(fromPt, toPt, 20),
            });
          } else if (from.kind === 'rail-terminal' || (mode === 'rail' && to.kind === 'port')) {
            legs.push({
              kind: 'trunk',
              mode: 'rail',
              from: from.id,
              to: to.id,
              fromName: from.name_zh,
              toName: to.name_zh,
              distanceKm: round1(haversineKm(fromPt, toPt) * 1.18),
              geometry: greatCircleArc(fromPt, toPt, 20),
            });
          } else {
            const road = haversineKm(fromPt, toPt) >= 40
              ? shortestRoadPath(resolveRoadVertex(from), resolveRoadVertex(to))
              : null;
            if (road && road.coords.length >= 2) {
              const geometry = dedupeCoords([fromPt, ...road.coords, toPt]);
              const distanceKm = round1(
                road.distanceKm
                + haversineKm(fromPt, road.coords[0])
                + haversineKm(road.coords[road.coords.length - 1], toPt),
              );
              legs.push({
                kind: 'drayage',
                mode: 'road',
                from: from.id,
                to: to.id,
                fromName: from.name_zh,
                toName: to.name_zh,
                distanceKm,
                geometry,
              });
            } else {
              legs.push({
                kind: 'drayage',
                mode: 'road',
                from: from.id,
                to: to.id,
                fromName: from.name_zh,
                toName: to.name_zh,
                distanceKm: round1(haversineKm(fromPt, toPt) * 1.2),
                geometry: [fromPt, toPt],
              });
            }
          }
        }

        const totalKm = round1(legs.reduce((sum, leg) => sum + (leg.distanceKm ?? 0), 0));
        const totalDays = round1(legs.reduce((sum, leg) => sum + legTransitDays(leg), 0));
        const costIndex = mode === 'air' ? 320 : mode === 'rail' ? 180 : 100;

        output[path.id] = {
          mode,
          legs,
          nodeSequence: stops.map(s => s.id),
          waypoints: stops.map((s, idx) => ({
            id: s.id,
            type: s.type,
            code: s.code,
            lon: s.lon,
            lat: s.lat,
            name_zh: s.name_zh,
            name_en: s.name_en,
            role: idx === 0 ? 'origin' : idx === stops.length - 1 ? 'destination' : 'via',
          })),
          metrics: {
            distanceKm: totalKm,
            transitDays: totalDays,
            costIndex,
          },
          chokepoints,
        };
      }
    }
  }

  return output;
}
