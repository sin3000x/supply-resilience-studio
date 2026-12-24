import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { AgentPersona, EntityType, Language, OntologyGraph, OntologyNode, RelationType } from '../../types'

export type GraphViewMode = 'layered' | 'sphere' | 'topdown'

export interface OntologyGraph3DProps {
  graph: OntologyGraph
  personas: AgentPersona[]
  exposure: { direct: Set<string>; affected: Set<string> }
  lang: Language
  mode: GraphViewMode
  selectedId: string | null
  onSelect: (id: string | null) => void
  selectedEdgeId?: string | null
  onSelectEdge?: (id: string | null) => void
  filterType: EntityType | ''
  activeRelation: RelationType | null
  riskChainOnly: boolean
  resetNonce: number
  zoomAction: { dir: 1 | -1; nonce: number } | null
}

type ThemePalette = {
  bg: number
  gridMajor: number
  gridMinor: number
  shell: number
  dropLine: number
  entity: Record<EntityType, number>
  relation: Record<RelationType, number>
  direct: number
  downstream: number
  agent: number
  agentOff: number
  select: number
}

const LIGHT_PALETTE: ThemePalette = {
  bg: 0xf4f7fb,
  gridMajor: 0xcbd5e1,
  gridMinor: 0xe2e8f0,
  shell: 0x94a3b8,
  dropLine: 0x94a3b8,
  entity: {
    factory: 0x059669,
    port: 0x2563eb,
    hub: 0x0d9488,
    warehouse: 0xd97706,
    consolidation_warehouse: 0xea580c,
    market: 0x0891b2,
    product: 0x8b5cf6,
    logistics_service: 0x4f46e5,
    backup_provider: 0xc026d3,
    chokepoint: 0xe11d48,
    airspace: 0xf43f5e,
  },
  relation: {
    SUPPLIES: 0x2563eb,
    STOCKS: 0x8b5cf6,
    OPERATED_BY: 0x0d9488,
    DEPENDS_ON: 0x64748b,
    CONTRACTS: 0x059669,
    EXPOSED_TO: 0xe11d48,
  },
  direct: 0xe11d48,
  downstream: 0xd97706,
  agent: 0x6366f1,
  agentOff: 0x94a3b8,
  select: 0x1d4ed8,
}

const DARK_PALETTE: ThemePalette = {
  bg: 0x080c14,
  gridMajor: 0x24344d,
  gridMinor: 0x152033,
  shell: 0x3b5278,
  dropLine: 0x475569,
  entity: {
    factory: 0x34d399,
    port: 0x38bdf8,
    hub: 0x2dd4bf,
    warehouse: 0xfbbf24,
    consolidation_warehouse: 0xfb923c,
    market: 0x22d3ee,
    product: 0xc084fc,
    logistics_service: 0x818cf8,
    backup_provider: 0xe879f9,
    chokepoint: 0xfb7185,
    airspace: 0xfda4af,
  },
  relation: {
    SUPPLIES: 0x60a5fa,
    STOCKS: 0xc084fc,
    OPERATED_BY: 0x2dd4bf,
    DEPENDS_ON: 0x94a3b8,
    CONTRACTS: 0x34d399,
    EXPOSED_TO: 0xfb7185,
  },
  direct: 0xfb7185,
  downstream: 0xfbbf24,
  agent: 0xa5b4fc,
  agentOff: 0x64748b,
  select: 0x7dd3fc,
}

const EDGE_DASH: Partial<Record<RelationType, { dashSize: number; gapSize: number }>> = {
  STOCKS: { dashSize: 0.9, gapSize: 0.45 },
  OPERATED_BY: { dashSize: 1.2, gapSize: 0.5 },
  DEPENDS_ON: { dashSize: 0.32, gapSize: 0.5 },
  CONTRACTS: { dashSize: 1.5, gapSize: 0.65 },
  EXPOSED_TO: { dashSize: 0.48, gapSize: 0.42 },
}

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

const GROUND_Y = -3.1
const CURVE_SEGMENTS = 28

function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark'
}

function computeLayouts(graph: OntologyGraph, agentNodeIds: Set<string>) {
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

function createNodeGeometry(type: EntityType): THREE.BufferGeometry {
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

function writeCurvePoints(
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

type NodeRecord = {
  node: OntologyNode
  group: THREE.Group
  mesh: THREE.Mesh
  mat: THREE.MeshStandardMaterial
  statusRing?: THREE.Mesh
  statusRingMat?: THREE.MeshBasicMaterial
  dropLine?: THREE.Line
  dropMat?: THREE.LineBasicMaterial
  labelObj: CSS2DObject
  labelEl: HTMLButtonElement
  currentPos: THREE.Vector3
  baseScale: number
  hasAgent: boolean
  agentEnabled: boolean
}

type EdgeRecord = {
  id: string
  source: string
  target: string
  type: RelationType
  line: THREE.Line
  mat: THREE.LineBasicMaterial | THREE.LineDashedMaterial
  positions: Float32Array
  offsetSign: number
}

export function OntologyGraph3D(props: OntologyGraph3DProps) {
  const {
    graph, personas, exposure, lang, mode, selectedId, onSelect,
    selectedEdgeId = null, onSelectEdge,
    filterType, activeRelation, riskChainOnly, resetNonce, zoomAction,
  } = props

  const mountRef = useRef<HTMLDivElement>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const onSelectEdgeRef = useRef(onSelectEdge)
  onSelectEdgeRef.current = onSelectEdge

  const stateRef = useRef({
    mode,
    selectedId,
    selectedEdgeId,
    filterType,
    activeRelation,
    riskChainOnly,
    lang,
    exposure,
    personas,
  })
  stateRef.current = {
    mode,
    selectedId,
    selectedEdgeId,
    filterType,
    activeRelation,
    riskChainOnly,
    lang,
    exposure,
    personas,
  }

  const agentNodeIds = useMemo(() => new Set(personas.map(p => p.entityId)), [personas])
  const layouts = useMemo(() => computeLayouts(graph, agentNodeIds), [graph, agentNodeIds])
  const layoutsRef = useRef(layouts)
  layoutsRef.current = layouts

  const apiRef = useRef<{
    applyVisualState: () => void
    applyTheme: () => void
    transitionToMode: (m: GraphViewMode) => void
    moveCameraToMode: (m: GraphViewMode) => void
    focusNode: (id: string) => void
    zoomBy: (dir: 1 | -1) => void
  } | null>(null)

  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    let dark = isDarkTheme()
    let palette = dark ? DARK_PALETTE : LIGHT_PALETTE

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(palette.bg)

    const width = container.clientWidth || 960
    const height = container.clientHeight || 560
    const { scaleFactor, sphereScale, densityScale } = layoutsRef.current

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, Math.max(240, 260 * scaleFactor))
    const initPose =
      stateRef.current.mode === 'sphere'
        ? new THREE.Vector3(0, 5 * sphereScale, 45 * sphereScale)
        : stateRef.current.mode === 'topdown'
          ? new THREE.Vector3(0, 52 * scaleFactor, 0.02)
          : new THREE.Vector3(0, 21 * scaleFactor, 40 * scaleFactor)
    camera.position.copy(initPose)

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(width, height)
    renderer.domElement.className = 'ontology-3d-canvas'
    container.appendChild(renderer.domElement)

    const labelRenderer = new CSS2DRenderer()
    labelRenderer.setSize(width, height)
    labelRenderer.domElement.className = 'ontology-3d-labels'
    container.appendChild(labelRenderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = false
    controls.minDistance = 14
    controls.maxDistance = 88 * scaleFactor
    controls.maxPolarAngle = Math.PI * 0.88

    function applyControlsForMode(m: GraphViewMode) {
      if (m === 'topdown') {
        controls.enableRotate = false
        controls.enablePan = true
        controls.screenSpacePanning = true
        controls.mouseButtons = {
          LEFT: THREE.MOUSE.PAN,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }
        controls.touches = {
          ONE: THREE.TOUCH.PAN,
          TWO: THREE.TOUCH.DOLLY_PAN,
        }
      } else {
        controls.enableRotate = true
        controls.enablePan = true
        controls.screenSpacePanning = true
        controls.mouseButtons = {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }
        controls.touches = {
          ONE: THREE.TOUCH.ROTATE,
          TWO: THREE.TOUCH.DOLLY_PAN,
        }
      }
    }
    applyControlsForMode(stateRef.current.mode)

    const ambient = new THREE.AmbientLight(0xffffff, dark ? 0.85 : 1.05)
    scene.add(ambient)
    const keyLight = new THREE.DirectionalLight(0xffffff, dark ? 1.15 : 0.95)
    keyLight.position.set(18, 34, 24)
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x93c5fd, dark ? 0.55 : 0.35)
    rimLight.position.set(-24, 14, -22)
    scene.add(rimLight)

    // Ground architectural grid (for layered / topdown)
    const gridGroup = new THREE.Group()
    const gridHelper = new THREE.GridHelper(
      56 * scaleFactor,
      Math.round(28 * scaleFactor),
      palette.gridMajor,
      palette.gridMinor,
    )
    gridHelper.position.y = GROUND_Y
    const gridMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material]
    gridMats.forEach(m => {
      m.transparent = true
      m.opacity = 0.45
    })
    gridGroup.add(gridHelper)
    scene.add(gridGroup)

    // Static wireframe shell (for sphere mode)
    const shellGroup = new THREE.Group()
    const icoGeo = new THREE.IcosahedronGeometry(13.0 * sphereScale, 2)
    const shellWireGeo = new THREE.EdgesGeometry(icoGeo)
    icoGeo.dispose()
    const shellMat = new THREE.LineBasicMaterial({
      color: palette.shell,
      transparent: true,
      opacity: dark ? 0.15 : 0.14,
      depthWrite: false,
    })
    shellGroup.add(new THREE.LineSegments(shellWireGeo, shellMat))

    const eqGeo = new THREE.RingGeometry(13.85 * sphereScale, 13.92 * sphereScale, 96)
    const eqMat = new THREE.MeshBasicMaterial({
      color: palette.shell,
      transparent: true,
      opacity: dark ? 0.21 : 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const eqRing = new THREE.Mesh(eqGeo, eqMat)
    eqRing.rotation.x = Math.PI / 2
    shellGroup.add(eqRing)
    shellGroup.visible = stateRef.current.mode === 'sphere'
    gridGroup.visible = stateRef.current.mode !== 'sphere'
    scene.add(shellGroup)

    const degree = new Map<string, number>()
    for (const edge of graph.edges) {
      degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
    }

    const nodeRecords = new Map<string, NodeRecord>()
    const pickables: THREE.Object3D[] = []
    const sharedGeos = new Map<EntityType, THREE.BufferGeometry>()
    const statusRingGeo = new THREE.RingGeometry(1.12, 1.28, 32)

    for (const item of graph.nodes) {
      let geo = sharedGeos.get(item.type)
      if (!geo) {
        geo = createNodeGeometry(item.type)
        sharedGeos.set(item.type, geo)
      }

      const initPos = (stateRef.current.mode === 'sphere'
        ? layoutsRef.current.sphere.get(item.id)
        : layoutsRef.current.layered.get(item.id))!.clone()

      const deg = degree.get(item.id) ?? 1
      const baseScale = Math.min(1.22, 0.86 + deg * 0.045) * densityScale

      const group = new THREE.Group()
      group.position.copy(initPos)

      const mat = new THREE.MeshStandardMaterial({
        color: palette.entity[item.type] ?? palette.entity.logistics_service,
        roughness: 0.35,
        metalness: 0.12,
        transparent: true,
        opacity: 1,
      })

      const mesh = new THREE.Mesh(geo, mat)
      mesh.scale.setScalar(baseScale)
      if (item.type === 'product') mesh.rotation.y = Math.PI / 4
      mesh.userData.entityId = item.id
      group.add(mesh)
      pickables.push(mesh)

      // Single subtle accent ring (at most 1 per node: selection or risk exposure)
      const statusRingMat = new THREE.MeshBasicMaterial({
        color: palette.direct,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const statusRing = new THREE.Mesh(statusRingGeo, statusRingMat)
      statusRing.rotation.x = Math.PI / 2
      statusRing.scale.setScalar(baseScale)
      statusRing.visible = false
      group.add(statusRing)

      const nodePersonas = personas.filter(p => p.entityId === item.id)
      const hasAgent = nodePersonas.length > 0
      const agentEnabled = nodePersonas.some(p => p.enabled)

      let dropLine: THREE.Line | undefined
      let dropMat: THREE.LineBasicMaterial | undefined
      if (item.type === 'chokepoint' || item.type === 'airspace') {
        const dropGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, -0.9, 0),
          new THREE.Vector3(0, GROUND_Y - initPos.y, 0),
        ])
        dropMat = new THREE.LineBasicMaterial({
          color: palette.dropLine,
          transparent: true,
          opacity: 0.32,
        })
        dropLine = new THREE.Line(dropGeo, dropMat)
        group.add(dropLine)
      }

      const labelEl = document.createElement('button')
      labelEl.type = 'button'
      labelEl.className = 'ontology-3d-label'
      labelEl.dataset.entity = item.id
      labelEl.dataset.kind = item.type
      labelEl.addEventListener('click', ev => {
        ev.stopPropagation()
        onSelectEdgeRef.current?.(null)
        onSelectRef.current(stateRef.current.selectedId === item.id ? null : item.id)
      })
      const labelObj = new CSS2DObject(labelEl)
      labelObj.position.set(0, -1.32 * baseScale, 0)
      group.add(labelObj)

      scene.add(group)
      nodeRecords.set(item.id, {
        node: item,
        group,
        mesh,
        mat,
        statusRing,
        statusRingMat,
        dropLine,
        dropMat,
        labelObj,
        labelEl,
        currentPos: initPos,
        baseScale,
        hasAgent,
        agentEnabled,
      })
    }

    const edgeRecords: EdgeRecord[] = []
    const edgePickables: THREE.Line[] = []
    const pairCount = new Map<string, number>()
    for (const edge of graph.edges) {
      const fromRec = nodeRecords.get(edge.source)
      const toRec = nodeRecords.get(edge.target)
      if (!fromRec || !toRec) continue

      const pairKey = [edge.source, edge.target].sort().join(':')
      const seen = pairCount.get(pairKey) ?? 0
      pairCount.set(pairKey, seen + 1)
      const offsetSign = seen === 0 ? 0 : seen % 2 === 1 ? 1 : -1

      const positions = new Float32Array((CURVE_SEGMENTS + 1) * 3)
      writeCurvePoints(
        fromRec.currentPos,
        toRec.currentPos,
        stateRef.current.mode === 'sphere',
        offsetSign,
        positions,
      )
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))

      const dash = EDGE_DASH[edge.type]
      const edgeColor = palette.relation[edge.type] ?? palette.relation.DEPENDS_ON
      const mat = dash
        ? new THREE.LineDashedMaterial({
            color: edgeColor,
            dashSize: dash.dashSize,
            gapSize: dash.gapSize,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
          })
        : new THREE.LineBasicMaterial({
            color: edgeColor,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
          })
      const edgeId = edge.id ?? `${edge.type}_${edge.source}_${edge.target}`
      const line = new THREE.Line(geo, mat)
      line.userData.edgeId = edgeId
      if (dash) line.computeLineDistances()
      scene.add(line)
      edgePickables.push(line)
      edgeRecords.push({
        id: edgeId,
        source: edge.source,
        target: edge.target,
        type: edge.type,
        line,
        mat,
        positions,
        offsetSign,
      })
    }

    let hoveredId: string | null = null
    let hoveredEdgeId: string | null = null
    let animRaf = 0
    const camDir = new THREE.Vector3()
    const nodeDir = new THREE.Vector3()

    function cancelTransition() {
      if (animRaf) {
        cancelAnimationFrame(animRaf)
        animRaf = 0
      }
    }

    function modeCameraPose(m: GraphViewMode): { pos: THREE.Vector3; target: THREE.Vector3 } {
      if (m === 'layered') {
        return { pos: new THREE.Vector3(0, 21 * scaleFactor, 40 * scaleFactor), target: new THREE.Vector3(0, 0.2, 0.5) }
      }
      if (m === 'sphere') {
        return { pos: new THREE.Vector3(0, 5 * sphereScale, 45 * sphereScale), target: new THREE.Vector3(0, 0, 0) }
      }
      return { pos: new THREE.Vector3(0, 52 * scaleFactor, 0.02), target: new THREE.Vector3(0, 0, 0) }
    }

    const projVec = new THREE.Vector3()
    function renderFrame() {
      const { mode: curMode, selectedId: selId, lang: curLang, exposure: exp } = stateRef.current
      const isSphere = curMode === 'sphere'
      const viewW = renderer.domElement.clientWidth || width
      const viewH = renderer.domElement.clientHeight || height
      camDir.copy(camera.position).normalize()

      const candidates: {
        rec: NodeRecord
        x: number
        y: number
        w: number
        h: number
        priority: number
        dist: number
        alwaysShow: boolean
      }[] = []

      for (const rec of nodeRecords.values()) {
        const isBack = isSphere && nodeDir.copy(rec.currentPos).normalize().dot(camDir) < -0.08
        rec.labelEl.dataset.back = String(isBack)
        if (isBack || rec.labelEl.dataset.dim === 'true') {
          rec.labelEl.dataset.occluded = 'false'
          continue
        }
        projVec.copy(rec.currentPos).project(camera)
        if (projVec.z > 1) {
          rec.labelEl.dataset.occluded = 'true'
          continue
        }
        const sx = (projVec.x * 0.5 + 0.5) * viewW
        const sy = (-projVec.y * 0.5 + 0.5) * viewH
        const name = rec.node.name[curLang]
        const w = Math.min(180, name.length * 11 + (rec.hasAgent ? 36 : 18))
        const h = 24
        const id = rec.node.id
        const isSelected = selId === id
        const isHovered = hoveredId === id
        const isDirect = exp.direct.has(id)
        const isDownstream = !isDirect && exp.affected.has(id)
        const priority = isSelected ? 5 : isHovered ? 4 : isDirect ? 3 : rec.hasAgent ? 2 : isDownstream ? 1 : 0
        candidates.push({
          rec,
          x: sx - w / 2,
          y: sy - h / 2,
          w,
          h,
          priority,
          dist: rec.currentPos.distanceToSquared(camera.position),
          alwaysShow: isSelected || isHovered,
        })
      }

      candidates.sort((a, b) => b.priority - a.priority || a.dist - b.dist)
      const placed: { x: number; y: number; w: number; h: number }[] = []
      for (const item of candidates) {
        const collides = placed.some(
          box =>
            item.x < box.x + box.w + 4 &&
            item.x + item.w + 4 > box.x &&
            item.y < box.y + box.h + 4 &&
            item.y + item.h + 4 > box.y,
        )
        if (!item.alwaysShow && collides) {
          item.rec.labelEl.dataset.occluded = 'true'
        } else {
          item.rec.labelEl.dataset.occluded = 'false'
          placed.push({ x: item.x, y: item.y, w: item.w, h: item.h })
        }
      }

      renderer.render(scene, camera)
      labelRenderer.render(scene, camera)
    }

    function transitionToMode(m: GraphViewMode) {
      cancelTransition()
      applyControlsForMode(m)
      const toSphere = m === 'sphere'
      const targetMap = toSphere ? layoutsRef.current.sphere : layoutsRef.current.layered
      const startNodes = new Map<string, THREE.Vector3>()
      for (const rec of nodeRecords.values()) {
        startNodes.set(rec.node.id, rec.currentPos.clone())
      }
      const startCam = camera.position.clone()
      const startTarget = controls.target.clone()
      const { pos: endCam, target: endTarget } = modeCameraPose(m)

      const shellTarget = toSphere ? (dark ? 0.15 : 0.14) : 0
      const gridTarget = toSphere ? 0 : 0.45
      const shellStart = shellGroup.visible ? shellMat.opacity : 0
      const gridStart = gridGroup.visible ? gridMats[0].opacity : 0

      shellGroup.visible = true
      gridGroup.visible = true

      const startTime = performance.now()
      const duration = 520

      const step = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / duration)
        const ease = 1 - Math.pow(1 - rawT, 3)

        camera.position.lerpVectors(startCam, endCam, ease)
        controls.target.lerpVectors(startTarget, endTarget, ease)
        controls.update()

        for (const rec of nodeRecords.values()) {
          const from = startNodes.get(rec.node.id)!
          const to = targetMap.get(rec.node.id)!
          rec.currentPos.lerpVectors(from, to, ease)
          rec.group.position.copy(rec.currentPos)
          if (rec.dropLine) {
            const posAttr = rec.dropLine.geometry.getAttribute('position') as THREE.BufferAttribute
            posAttr.setXYZ(1, 0, GROUND_Y - rec.currentPos.y, 0)
            posAttr.needsUpdate = true
          }
        }

        for (const edge of edgeRecords) {
          const from = nodeRecords.get(edge.source)!.currentPos
          const to = nodeRecords.get(edge.target)!.currentPos
          writeCurvePoints(from, to, toSphere, edge.offsetSign, edge.positions)
          ;(edge.line.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
          if (EDGE_DASH[edge.type]) edge.line.computeLineDistances()
        }

        const shellOp = THREE.MathUtils.lerp(shellStart, shellTarget, ease)
        shellMat.opacity = shellOp
        eqMat.opacity = shellOp * 1.4
        const gridOp = THREE.MathUtils.lerp(gridStart, gridTarget, ease)
        gridMats.forEach(mat => { mat.opacity = gridOp })

        renderFrame()

        if (rawT < 1) {
          animRaf = requestAnimationFrame(step)
        } else {
          animRaf = 0
          shellGroup.visible = toSphere
          gridGroup.visible = !toSphere
          renderFrame()
        }
      }

      animRaf = requestAnimationFrame(step)
    }

    function moveCameraToMode(m: GraphViewMode) {
      cancelTransition()
      applyControlsForMode(m)
      const { pos, target } = modeCameraPose(m)
      camera.position.copy(pos)
      controls.target.copy(target)
      controls.update()
      renderFrame()
    }

    function focusNode(id: string) {
      const rec = nodeRecords.get(id)
      if (!rec) return
      const target = rec.currentPos.clone()
      if (stateRef.current.mode === 'sphere') {
        const dir = target.clone().normalize()
        camera.position.copy(target).addScaledVector(dir, 18)
        controls.target.copy(target).multiplyScalar(0.35)
      } else if (stateRef.current.mode === 'topdown') {
        camera.position.set(target.x, 26, target.z + 0.02)
        controls.target.copy(target)
      } else {
        camera.position.set(target.x * 0.75, target.y + 11.5, target.z + 19)
        controls.target.copy(target)
      }
      controls.update()
      renderFrame()
    }

    function computeHighlightSets() {
      const { selectedId: sel, selectedEdgeId: selEdge, filterType: fType, activeRelation: aRel, riskChainOnly: rOnly, exposure: exp } = stateRef.current
      const focusId = sel ?? hoveredId
      const focusEdgeId = selEdge ?? hoveredEdgeId
      const focusEdge = focusEdgeId ? edgeRecords.find(e => e.id === focusEdgeId) : undefined

      const riskNodes = new Set<string>([...exp.direct, ...exp.affected])
      if (rOnly) {
        for (const e of edgeRecords) {
          if ((e.type === 'OPERATED_BY' || e.type === 'DEPENDS_ON' || e.type === 'EXPOSED_TO') && (riskNodes.has(e.target) || riskNodes.has(e.source))) {
            riskNodes.add(e.source)
            riskNodes.add(e.target)
          }
        }
      }

      const typeMatched = new Set(
        graph.nodes.filter(n => !fType || n.type === fType).map(n => n.id),
      )

      const hop1Nodes = new Set<string>()
      const hop2Nodes = new Set<string>()
      const hop1Edges = new Set<EdgeRecord>()
      const hop2Edges = new Set<EdgeRecord>()

      if (focusId) {
        hop1Nodes.add(focusId)
        for (const e of edgeRecords) {
          if (e.source === focusId || e.target === focusId) {
            hop1Edges.add(e)
            hop1Nodes.add(e.source)
            hop1Nodes.add(e.target)
          }
        }
        for (const e of edgeRecords) {
          if (hop1Edges.has(e)) continue
          if (hop1Nodes.has(e.source) || hop1Nodes.has(e.target)) {
            hop2Edges.add(e)
            hop2Nodes.add(e.source)
            hop2Nodes.add(e.target)
          }
        }
      }

      const relNodes = new Set<string>()
      if (aRel) {
        for (const e of edgeRecords) {
          if (e.type === aRel) {
            relNodes.add(e.source)
            relNodes.add(e.target)
          }
        }
      }

      return { focusId, focusEdge, riskNodes, typeMatched, hop1Nodes, hop2Nodes, hop1Edges, hop2Edges, relNodes }
    }

    function applyVisualState() {
      const { selectedId: sel, selectedEdgeId: selEdge, filterType: fType, activeRelation: aRel, riskChainOnly: rOnly, lang: curLang, exposure: exp, personas: curPersonas } = stateRef.current
      const { focusId, focusEdge, riskNodes, typeMatched, hop1Nodes, hop2Nodes, hop1Edges, hop2Edges, relNodes } = computeHighlightSets()

      for (const rec of nodeRecords.values()) {
        const id = rec.node.id
        const isDirect = exp.direct.has(id)
        const isDownstream = !isDirect && exp.affected.has(id)
        const nodePersonas = curPersonas.filter(p => p.entityId === id)
        rec.agentEnabled = nodePersonas.some(p => p.enabled)

        const isEdgeEndpoint = Boolean(focusEdge && (focusEdge.source === id || focusEdge.target === id))
        let opacity = 1
        if (rOnly && !riskNodes.has(id)) opacity = 0.1
        else if (fType && !typeMatched.has(id)) opacity = 0.16
        else if (aRel && !relNodes.has(id)) opacity = 0.14
        else if (focusId) {
          if (id === focusId || hop1Nodes.has(id)) opacity = 1
          else if (hop2Nodes.has(id)) opacity = 0.48
          else opacity = 0.12
        } else if (focusEdge) {
          opacity = isEdgeEndpoint ? 1 : 0.18
        }

        const isSelected = sel === id
        const isHovered = hoveredId === id
        rec.mat.opacity = opacity
        rec.mat.emissive.setHex(
          isSelected || isHovered || isEdgeEndpoint
            ? (palette.entity[rec.node.type] ?? palette.entity.logistics_service)
            : isDirect
              ? palette.direct
              : 0x000000,
        )
        rec.mat.emissiveIntensity = isSelected ? 0.22 : isHovered ? 0.14 : isEdgeEndpoint ? 0.16 : isDirect ? 0.18 : 0

        const scaleBoost = isSelected ? 1.2 : isHovered ? 1.1 : isEdgeEndpoint ? 1.08 : 1
        rec.mesh.scale.setScalar(rec.baseScale * scaleBoost)

        if (rec.dropMat) {
          rec.dropMat.opacity = stateRef.current.mode === 'sphere' ? 0 : opacity * 0.32
        }
        if (rec.statusRing && rec.statusRingMat) {
          const showRing = (isDirect || isSelected) && opacity > 0.3
          rec.statusRing.visible = showRing
          rec.statusRingMat.color.setHex(isSelected ? palette.select : palette.direct)
          rec.statusRingMat.opacity = showRing ? (isSelected ? 0.78 : 0.62) : 0
        }

        const statusKey = isDirect ? 'direct' : isDownstream ? 'downstream' : 'clear'
        rec.labelEl.dataset.exposure = statusKey
        rec.labelEl.dataset.selected = String(isSelected)
        rec.labelEl.dataset.dim = String(opacity < 0.3)
        rec.labelEl.dataset.secondary = String(opacity >= 0.3 && opacity < 0.7)
        rec.labelEl.innerHTML = `${isDirect || isDownstream ? `<i class="label-dot ${statusKey}"></i>` : ''}<span>${rec.node.name[curLang]}</span>${rec.hasAgent ? `<em class="label-ai${rec.agentEnabled ? '' : ' off'}">AI</em>` : ''}`
      }

      for (const edge of edgeRecords) {
        const inRisk = riskNodes.has(edge.source) && riskNodes.has(edge.target)
        const inType = !fType || typeMatched.has(edge.source) || typeMatched.has(edge.target)
        const matchesRel = !aRel || edge.type === aRel
        const isHop1 = hop1Edges.has(edge)
        const isHop2 = hop2Edges.has(edge)
        const isFocusedEdge = focusEdge?.id === edge.id

        let opacity = dark ? 0.44 : 0.48
        if (rOnly && !inRisk) {
          opacity = 0.04
        } else if (!inType || !matchesRel) {
          opacity = 0.045
        } else if (isFocusedEdge) {
          opacity = 1
        } else if (focusId) {
          if (isHop1) opacity = 1
          else if (isHop2) opacity = 0.4
          else opacity = 0.05
        } else if (focusEdge) {
          opacity = 0.08
        } else {
          if (aRel === edge.type) opacity = 1
          else if (edge.type === 'EXPOSED_TO' && (exp.direct.has(edge.target) || exp.direct.has(edge.source))) opacity = 0.95
          else if (rOnly && inRisk) opacity = 0.85
        }

        const isSelectedEdge = selEdge === edge.id
        edge.mat.color.setHex(isSelectedEdge ? palette.select : (palette.relation[edge.type] ?? palette.relation.DEPENDS_ON))
        edge.mat.opacity = opacity
      }

      renderFrame()
    }

    function applyTheme() {
      dark = isDarkTheme()
      palette = dark ? DARK_PALETTE : LIGHT_PALETTE
      scene.background = new THREE.Color(palette.bg)
      ambient.intensity = dark ? 0.85 : 1.05
      keyLight.intensity = dark ? 1.15 : 0.95
      rimLight.intensity = dark ? 0.55 : 0.35

      const gridColors = gridHelper.geometry.getAttribute('color')
      if (gridColors) {
        const major = new THREE.Color(palette.gridMajor)
        const minor = new THREE.Color(palette.gridMinor)
        for (let i = 0; i < gridColors.count; i++) {
          const c = i < 8 ? major : minor
          gridColors.setXYZ(i, c.r, c.g, c.b)
        }
        gridColors.needsUpdate = true
      }

      shellMat.color.setHex(palette.shell)
      shellMat.opacity = dark ? 0.15 : 0.14
      eqMat.color.setHex(palette.shell)
      eqMat.opacity = dark ? 0.21 : 0.2
      for (const rec of nodeRecords.values()) {
        rec.mat.color.setHex(palette.entity[rec.node.type] ?? palette.entity.logistics_service)
        if (rec.dropMat) rec.dropMat.color.setHex(palette.dropLine)
      }
      applyVisualState()
    }

    function zoomBy(dir: 1 | -1) {
      const offset = camera.position.clone().sub(controls.target)
      const factor = dir > 0 ? 0.78 : 1.28
      const nextLen = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance)
      offset.setLength(nextLen)
      camera.position.copy(controls.target).add(offset)
      controls.update()
      renderFrame()
    }

    apiRef.current = {
      applyVisualState,
      applyTheme,
      transitionToMode,
      moveCameraToMode,
      focusNode,
      zoomBy,
    }

    // Re-render strictly on demand when user orbits/pans/zooms
    controls.addEventListener('change', renderFrame)

    const raycaster = new THREE.Raycaster()
    raycaster.params.Line.threshold = 0.65
    const pointer = new THREE.Vector2()
    let downPt: [number, number] | null = null

    function pickTarget(clientX: number, clientY: number): { kind: 'node' | 'edge'; id: string } | null {
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const nodeHits = raycaster.intersectObjects(pickables, false)
      const nodeId = nodeHits[0]?.object.userData.entityId as string | undefined
      if (nodeId) return { kind: 'node', id: nodeId }

      const visibleLines = edgePickables.filter(line => (line.material as THREE.Material).opacity > 0.12)
      const edgeHits = raycaster.intersectObjects(visibleLines, false)
      const edgeId = edgeHits[0]?.object.userData.edgeId as string | undefined
      return edgeId ? { kind: 'edge', id: edgeId } : null
    }

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return
      cancelTransition()
      downPt = [ev.clientX, ev.clientY]
    }
    const onPointerMove = (ev: PointerEvent) => {
      if (downPt) return
      const hit = pickTarget(ev.clientX, ev.clientY)
      const nextNode = hit?.kind === 'node' ? hit.id : null
      const nextEdge = hit?.kind === 'edge' ? hit.id : null
      if (nextNode !== hoveredId || nextEdge !== hoveredEdgeId) {
        hoveredId = nextNode
        hoveredEdgeId = nextEdge
        renderer.domElement.style.cursor = hit ? 'pointer' : 'grab'
        applyVisualState()
      }
    }
    const onPointerUp = (ev: PointerEvent) => {
      if (!downPt) return
      const moved = Math.hypot(ev.clientX - downPt[0], ev.clientY - downPt[1])
      downPt = null
      if (moved < 5) {
        const hit = pickTarget(ev.clientX, ev.clientY)
        if (hit?.kind === 'node') {
          onSelectEdgeRef.current?.(null)
          onSelectRef.current(stateRef.current.selectedId === hit.id ? null : hit.id)
        } else if (hit?.kind === 'edge') {
          onSelectRef.current(null)
          onSelectEdgeRef.current?.(stateRef.current.selectedEdgeId === hit.id ? null : hit.id)
        } else {
          if (stateRef.current.selectedId) onSelectRef.current(null)
          if (stateRef.current.selectedEdgeId) onSelectEdgeRef.current?.(null)
        }
      }
    }
    const onPointerLeave = () => {
      downPt = null
      if (hoveredId || hoveredEdgeId) {
        hoveredId = null
        hoveredEdgeId = null
        applyVisualState()
      }
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('pointerleave', onPointerLeave)

    const resizeObs = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width
      const h = entry.contentRect.height
      if (!w || !h) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      labelRenderer.setSize(w, h)
      renderFrame()
    })
    resizeObs.observe(container)

    const themeObs = new MutationObserver(() => applyTheme())
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    applyVisualState()

    return () => {
      cancelTransition()
      resizeObs.disconnect()
      themeObs.disconnect()
      controls.removeEventListener('change', renderFrame)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave)
      controls.dispose()
      sharedGeos.forEach(g => g.dispose())
      statusRingGeo.dispose()
      shellWireGeo.dispose()
      eqGeo.dispose()
      shellMat.dispose()
      eqMat.dispose()
      for (const rec of nodeRecords.values()) {
        rec.mat.dispose()
        rec.statusRingMat?.dispose()
        rec.dropLine?.geometry.dispose()
        rec.dropMat?.dispose()
      }
      for (const edge of edgeRecords) {
        edge.line.geometry.dispose()
        edge.mat.dispose()
      }
      renderer.dispose()
      renderer.domElement.remove()
      labelRenderer.domElement.remove()
      apiRef.current = null
    }
  }, [graph])

  useEffect(() => {
    apiRef.current?.applyVisualState()
  }, [selectedId, selectedEdgeId, filterType, activeRelation, riskChainOnly, lang, exposure, personas])

  const prevModeRef = useRef<GraphViewMode>(mode)
  useEffect(() => {
    if (prevModeRef.current !== mode) {
      prevModeRef.current = mode
      apiRef.current?.transitionToMode(mode)
      apiRef.current?.applyVisualState()
    }
  }, [mode])

  useEffect(() => {
    if (selectedId) apiRef.current?.focusNode(selectedId)
  }, [selectedId])

  useEffect(() => {
    if (resetNonce > 0) apiRef.current?.moveCameraToMode(mode)
  }, [resetNonce, mode])

  useEffect(() => {
    if (zoomAction) apiRef.current?.zoomBy(zoomAction.dir)
  }, [zoomAction])

  return <div ref={mountRef} className="ontology-3d-stage" />
}
