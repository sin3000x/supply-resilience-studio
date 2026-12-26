import * as THREE from 'three'
import type { EntityType, OntologyGraph, OntologyNode } from '../../types'

export const CURVE_SEGMENTS = 28
const LAYER_Y: Record<EntityType, number> = {
  airspace: 5.2,
  chokepoint: 4.5,
  port: 1.5,
  factory: 0.7,
  hub: 0.7,
  market: 0.5,
  consolidation_warehouse: 0.25,
  warehouse: 0.1,
  logistics_service: -1.1,
  backup_provider: -1.1,
  product: -1.8,
}

export function computeLayouts(graph: OntologyGraph, agentNodeIds: Set<string>) {
  const nodeCount = Math.max(1, graph.nodes.length)
  const scaleFactor = nodeCount <= 32 ? 1 : Math.min(1.9, Math.sqrt(nodeCount / 29))
  const sphereScale = nodeCount <= 32 ? 1 : Math.min(1.5, Math.sqrt(nodeCount / 29))
  const densityScale = nodeCount <= 32 ? 1 : Math.max(0.56, Math.sqrt(32 / nodeCount))

  const raw = graph.nodes.map((node, index) => {
    const pos = node.position ?? [110 + (index % 7) * 202, 56 + Math.floor(index / 7) * 102]
    return { node, x: pos[0], y: pos[1] }
  })
  const xs = raw.map(item => item.x)
  const ys = raw.map(item => item.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const spanX = Math.max(1, maxX - minX)
  const spanY = Math.max(1, maxY - minY)

  const boardW = 48 * scaleFactor
  const boardD = 28 * scaleFactor

  const layered = new Map<string, THREE.Vector3>()
  const sphere = new Map<string, THREE.Vector3>()
  const layeredEntries: { vec: THREE.Vector3; u: number; ly: number; node: OntologyNode }[] = []

  raw.forEach(({ node, x, y }, idx) => {
    const u = (x - minX) / spanX
    const v = (y - minY) / spanY
    const lx = (u - 0.5) * boardW
    const lz = (v - 0.5) * boardD
    const ly = LAYER_Y[node.type] ?? 0
    const vec = new THREE.Vector3(lx, ly, lz)
    layered.set(node.id, vec)
    layeredEntries.push({ vec, u, ly, node })

    if (nodeCount <= 32) {
      const isRiskLayer = node.type === 'chokepoint' || node.type === 'airspace'
      const theta = (u - 0.5) * Math.PI * 1.72 + ((idx % 3) - 1) * 0.1
      const phi = (0.5 - v) * Math.PI * 0.62 + (isRiskLayer ? 0.1 : 0)
      const radius = (isRiskLayer || agentNodeIds.has(node.id) ? 14.8 : 13.6) * sphereScale
      const cosPhi = Math.cos(phi)
      sphere.set(
        node.id,
        new THREE.Vector3(
          radius * cosPhi * Math.sin(theta),
          radius * Math.sin(phi),
          radius * cosPhi * Math.cos(theta),
        ),
      )
    }
  })

  // Deterministic 2D separation pass to prevent same-layer horizontal overlaps
  const minSep = 3.1 * densityScale
  for (let iter = 0; iter < 24; iter++) {
    let moved = false
    for (let i = 0; i < layeredEntries.length; i++) {
      const a = layeredEntries[i].vec
      for (let j = i + 1; j < layeredEntries.length; j++) {
        const b = layeredEntries[j].vec
        if (Math.abs(a.y - b.y) >= 1.2) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const dist = Math.hypot(dx, dz)
        if (dist >= minSep) continue
        const push = (minSep - dist) * 0.5
        let nx = 1
        let nz = 0
        if (dist > 0.0001) {
          nx = dx / dist
          nz = dz / dist
        } else {
          const angle = ((i * 7 + j * 13) % 360) * (Math.PI / 180)
          nx = Math.cos(angle)
          nz = Math.sin(angle)
        }
        a.x -= nx * push
        a.z -= nz * push
        b.x += nx * push
        b.z += nz * push
        moved = true
      }
    }
    if (!moved) break
  }

  // Golden-angle Fibonacci sphere distribution for larger graphs (> 32 nodes)
  if (nodeCount > 32) {
    const ordered = [...layeredEntries].sort((a, b) => b.ly - a.ly || a.u - b.u)
    const goldenAngle = Math.PI * (3 - Math.sqrt(5))
    ordered.forEach((entry, i) => {
      const yNorm = 1 - ((i + 0.5) / ordered.length) * 1.76 - 0.12
      const y = THREE.MathUtils.clamp(yNorm, -0.92, 0.92)
      const ring = Math.sqrt(Math.max(0, 1 - y * y))
      const theta = goldenAngle * i
      const isRiskLayer = entry.node.type === 'chokepoint' || entry.node.type === 'airspace'
      const radius = (isRiskLayer || agentNodeIds.has(entry.node.id) ? 14.8 : 13.6) * sphereScale
      sphere.set(
        entry.node.id,
        new THREE.Vector3(
          radius * ring * Math.cos(theta),
          radius * y,
          radius * ring * Math.sin(theta),
        ),
      )
    })
  }

  return { layered, sphere, scaleFactor, sphereScale, densityScale }
}

export function createNodeGeometry(type: EntityType): THREE.BufferGeometry {
  switch (type) {
    case 'chokepoint':
    case 'airspace':
      return new THREE.OctahedronGeometry(0.95, 0)
    case 'port':
      return new THREE.CylinderGeometry(0.84, 0.84, 0.42, 24)
    case 'factory':
    case 'hub':
      return new THREE.CylinderGeometry(0.82, 0.82, 0.44, 6)
    case 'market':
      return new THREE.CylinderGeometry(0.8, 0.8, 0.4, 8)
    case 'warehouse':
      return new THREE.BoxGeometry(1.18, 0.56, 1.18)
    case 'consolidation_warehouse':
      return new THREE.BoxGeometry(1.12, 0.56, 1.12)
    case 'logistics_service':
      return new THREE.SphereGeometry(0.72, 20, 16)
    case 'backup_provider':
      return new THREE.SphereGeometry(0.68, 20, 16)
    case 'product':
      return new THREE.CylinderGeometry(0.76, 0.76, 0.34, 4)
    default:
      return new THREE.SphereGeometry(0.7, 16, 12)
  }
}

export function writeCurvePoints(
  from: THREE.Vector3,
  to: THREE.Vector3,
  isSphere: boolean,
  offsetSign: number,
  out: Float32Array,
) {
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5)
  const dist = from.distanceTo(to)

  if (isSphere) {
    const len = mid.length()
    if (len > 0.001) {
      const targetLen = Math.max(from.length(), to.length()) + Math.min(4.2, dist * 0.16)
      mid.multiplyScalar(targetLen / len)
    }
  } else {
    const lift = Math.min(6.4, 0.9 + dist * 0.16)
    mid.y = Math.max(from.y, to.y) + lift
    if (offsetSign !== 0) {
      const dx = to.x - from.x
      const dz = to.z - from.z
      const horiz = Math.hypot(dx, dz) || 1
      mid.x += (-dz / horiz) * offsetSign * 0.85
      mid.z += (dx / horiz) * offsetSign * 0.85
    }
  }

  const curve = new THREE.QuadraticBezierCurve3(from, mid, to)
  for (let i = 0; i <= CURVE_SEGMENTS; i++) {
    const pt = curve.getPoint(i / CURVE_SEGMENTS)
    out[i * 3] = pt.x
    out[i * 3 + 1] = pt.y
    out[i * 3 + 2] = pt.z
  }
}
