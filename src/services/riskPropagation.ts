import { anchors, laneLabel, severity } from './scenarioCatalog'
import { networkExposure } from './simulationContext'
import type {
  Exposure,
  InventoryLevel,
  Language,
  Localized,
  Mode,
  OntologyGraph,
  OntologyNode,
  ReferenceLane,
  RiskEvent,
  SimulationBranch,
  WarehouseImpact,
} from '../types'

const exposureRank: Record<Exposure, number> = { must: 4, main: 3, shared: 2, alt_only: 1 }

export interface PropagationEventItem {
  id: string
  event: RiskEvent
  tone: 'critical' | 'high' | 'guarded'
  anchorNames: string[]
}

export interface PropagationLaneItem {
  id: string
  label: string
  modes: { mode: Mode; exposure: Exposure }[]
  topExposure: Exposure
  verified: boolean
  eventIds: string[]
  anchors: string[]
}

export interface PropagationNodeItem {
  id: string
  node: OntologyNode
  direct: boolean
  lanes: string[]
  relationHint?: Localized
}

export interface PropagationOutcomeItem {
  id: string
  node: OntologyNode
  level: InventoryLevel | 'exposed'
  reason?: Localized
  direct: boolean
}

export interface PropagationLink {
  from: string
  to: string
  tone: 'critical' | 'high' | 'guarded'
}

export interface RiskPropagationModel {
  events: PropagationEventItem[]
  lanes: PropagationLaneItem[]
  midNodes: PropagationNodeItem[]
  outcomes: PropagationOutcomeItem[]
  eventToLane: PropagationLink[]
  laneToMid: PropagationLink[]
  midToOutcome: PropagationLink[]
  summary: {
    eventCount: number
    laneCount: number
    midCount: number
    outcomeCount: number
    atRiskWarehouses: number
  }
}

function laneAnchorsSet(lane: ReferenceLane | undefined): Set<string> {
  if (!lane) return new Set()
  const out = new Set<string>()
  for (const mode of Object.values(lane.modes)) {
    if (!mode) continue
    for (const anchorId of Object.keys(mode.anchor_exposure)) out.add(anchorId)
    for (const path of mode.paths) {
      for (const anchorId of path.anchors) out.add(anchorId)
    }
  }
  return out
}

export function buildRiskPropagation(
  selectedEvents: RiskEvent[],
  allLanes: ReferenceLane[],
  ontology: OntologyGraph | null,
  branch: SimulationBranch | undefined,
  lang: Language,
  simulationPending = false,
): RiskPropagationModel {
  const laneById = new Map(allLanes.map(lane => [lane.id, lane]))

  // 1. Events column
  const events: PropagationEventItem[] = selectedEvents.map(event => ({
    id: event.id,
    event,
    tone: severity(event.score),
    anchorNames: [...new Set([...event.avoidance, ...event.anchors])]
      .slice(0, 2)
      .map(id => anchors[id]?.name[lang] ?? id),
  }))

  // 2. Impacted existing routes column
  const laneMap = new Map<
    string,
    {
      modes: Map<Mode, Exposure>
      topExposure: Exposure
      verified: boolean
      eventIds: Set<string>
    }
  >()

  const eventToLane: PropagationLink[] = []
  for (const event of selectedEvents) {
    const seenForEvent = new Set<string>()
    for (const impact of event.lanes) {
      const existing = laneMap.get(impact.id) ?? {
        modes: new Map<Mode, Exposure>(),
        topExposure: impact.exposure,
        verified: impact.verified,
        eventIds: new Set<string>(),
      }
      const prevModeExp = existing.modes.get(impact.mode)
      if (!prevModeExp || exposureRank[prevModeExp] < exposureRank[impact.exposure]) {
        existing.modes.set(impact.mode, impact.exposure)
      }
      if (exposureRank[existing.topExposure] < exposureRank[impact.exposure]) {
        existing.topExposure = impact.exposure
      }
      existing.verified = existing.verified || impact.verified
      existing.eventIds.add(event.id)
      laneMap.set(impact.id, existing)

      if (!seenForEvent.has(impact.id)) {
        seenForEvent.add(impact.id)
        eventToLane.push({
          from: event.id,
          to: impact.id,
          tone: impact.exposure === 'must' ? 'critical' : impact.exposure === 'main' ? 'high' : 'guarded',
        })
      }
    }
  }

  const lanes: PropagationLaneItem[] = [...laneMap.entries()]
    .map(([id, info]) => ({
      id,
      label: laneLabel(id, lang, allLanes),
      modes: [...info.modes.entries()]
        .map(([mode, exposure]) => ({ mode, exposure }))
        .sort((a, b) => exposureRank[b.exposure] - exposureRank[a.exposure]),
      topExposure: info.topExposure,
      verified: info.verified,
      eventIds: [...info.eventIds],
      anchors: [...laneAnchorsSet(laneById.get(id))],
    }))
    .sort((a, b) => Number(b.verified) - Number(a.verified) || exposureRank[b.topExposure] - exposureRank[a.topExposure])

  if (!ontology || selectedEvents.length === 0) {
    return {
      events,
      lanes,
      midNodes: [],
      outcomes: [],
      eventToLane,
      laneToMid: [],
      midToOutcome: [],
      summary: {
        eventCount: events.length,
        laneCount: lanes.length,
        midCount: 0,
        outcomeCount: 0,
        atRiskWarehouses: 0,
      },
    }
  }

  const exposure = networkExposure(ontology, selectedEvents)
  const nodeById = new Map(ontology.nodes.map(node => [node.id, node]))
  const warehouseImpactById = new Map<string, WarehouseImpact>(
    (branch?.warehouses ?? []).map(item => [item.entityId, item]),
  )

  // Build adjacency for forward propagation through ontology graph
  const forwardAdj = new Map<string, Set<string>>()
  const addForward = (from: string, to: string) => {
    const set = forwardAdj.get(from) ?? new Set<string>()
    set.add(to)
    forwardAdj.set(from, set)
  }
  for (const edge of ontology.edges) {
    if (edge.type === 'EXPOSED_TO') {
      // Risk flows from chokepoint/airspace (target) -> port (source)
      addForward(edge.target, edge.source)
    } else if (edge.type === 'SUPPLIES') {
      addForward(edge.source, edge.target)
    } else if (edge.type === 'OPERATED_BY' || edge.type === 'DEPENDS_ON') {
      addForward(edge.target, edge.source)
    }
  }

  // Compute node-to-lane mapping from ontology edges & anchors
  const nodeLanesMap = new Map<string, Set<string>>()
  for (const edge of ontology.edges) {
    for (const laneId of edge.lanes) {
      if (!laneMap.has(laneId)) continue
      const s = nodeLanesMap.get(edge.source) ?? new Set<string>()
      s.add(laneId)
      nodeLanesMap.set(edge.source, s)
      const t = nodeLanesMap.get(edge.target) ?? new Set<string>()
      t.add(laneId)
      nodeLanesMap.set(edge.target, t)
    }
  }
  for (const lane of lanes) {
    const laneAnchorSet = new Set(lane.anchors)
    for (const node of ontology.nodes) {
      if (node.anchors.some(anchor => laneAnchorSet.has(anchor))) {
        const set = nodeLanesMap.get(node.id) ?? new Set<string>()
        set.add(lane.id)
        nodeLanesMap.set(node.id, set)
      }
    }
  }

  // 3. Mid-tier: exposed chokepoints, airspaces, ports, logistics services, and backup providers
  const midTypeOrder: Record<string, number> = {
    chokepoint: 0,
    airspace: 1,
    port: 2,
    logistics_service: 3,
    backup_provider: 4,
  }
  const exposedMidNodes = ontology.nodes
    .filter(
      node =>
        exposure.affected.has(node.id) &&
        (node.type === 'chokepoint' ||
          node.type === 'airspace' ||
          node.type === 'port' ||
          node.type === 'logistics_service' ||
          node.type === 'backup_provider'),
    )
    .sort((a, b) => {
      const directDiff = Number(exposure.direct.has(b.id)) - Number(exposure.direct.has(a.id))
      if (directDiff !== 0) return directDiff
      const typeDiff = (midTypeOrder[a.type] ?? 9) - (midTypeOrder[b.type] ?? 9)
      if (typeDiff !== 0) return typeDiff
      return (nodeLanesMap.get(b.id)?.size ?? 0) - (nodeLanesMap.get(a.id)?.size ?? 0)
    })

  const midNodes: PropagationNodeItem[] = exposedMidNodes.map(node => ({
    id: node.id,
    node,
    direct: exposure.direct.has(node.id),
    lanes: [...(nodeLanesMap.get(node.id) ?? [])],
  }))

  // 4. Outcome tier: exposed warehouses and hubs
  const levelRank: Record<InventoryLevel | 'exposed', number> = {
    redline: 3,
    warning: 2,
    exposed: 1,
    healthy: 0,
  }

  const exposedOutcomes = ontology.nodes
    .filter(
      node =>
        exposure.affected.has(node.id) &&
        (node.type === 'warehouse' ||
          node.type === 'consolidation_warehouse' ||
          node.type === 'hub' ||
          node.type === 'market'),
    )
    .map((node): PropagationOutcomeItem => {
      const impact = warehouseImpactById.get(node.id)
      const staleHealthy = simulationPending && impact?.level === 'healthy'
      return {
        id: node.id,
        node,
        level: staleHealthy ? 'exposed' : (impact?.level ?? 'exposed'),
        reason: staleHealthy ? undefined : impact?.reason,
        direct: exposure.direct.has(node.id),
      }
    })
    .sort((a, b) => {
      const rankDiff = levelRank[b.level] - levelRank[a.level]
      if (rankDiff !== 0) return rankDiff
      return (a.node.type === 'warehouse' ? 0 : 1) - (b.node.type === 'warehouse' ? 0 : 1)
    })

  // Connect lanes -> midNodes
  const laneToMid: PropagationLink[] = []
  const laneToMidSeen = new Set<string>()
  const midIdSet = new Set(midNodes.map(item => item.id))

  for (const lane of lanes) {
    const laneAnchorSet = new Set(lane.anchors)
    const directMidForLane = new Set<string>()
    for (const mid of midNodes) {
      const linkedByEdge = mid.lanes.includes(lane.id)
      const linkedByAnchor = mid.node.anchors.some(anchor => laneAnchorSet.has(anchor))
      if (linkedByEdge || linkedByAnchor) {
        directMidForLane.add(mid.id)
        const key = `${lane.id}->${mid.id}`
        if (!laneToMidSeen.has(key)) {
          laneToMidSeen.add(key)
          laneToMid.push({
            from: lane.id,
            to: mid.id,
            tone: mid.direct ? 'critical' : 'high',
          })
        }
      }
    }
    // Also connect the lane to exposed bottlenecks that its hubs/carriers are EXPOSED_TO
    for (const edge of ontology.edges) {
      if (edge.type === 'EXPOSED_TO' && directMidForLane.has(edge.source) && midIdSet.has(edge.target)) {
        const key = `${lane.id}->${edge.target}`
        if (!laneToMidSeen.has(key)) {
          laneToMidSeen.add(key)
          laneToMid.push({
            from: lane.id,
            to: edge.target,
            tone: 'critical',
          })
        }
      }
    }
  }

  // Connect midNodes -> outcomes using BFS reachability through ontology forward edges
  const midToOutcome: PropagationLink[] = []
  const midToOutcomeSeen = new Set<string>()
  const outcomeById = new Map(exposedOutcomes.map(item => [item.id, item]))

  for (const mid of midNodes) {
    const visited = new Set<string>([mid.id])
    const queue = [mid.id]
    while (queue.length > 0) {
      const current = queue.shift()!
      const neighbors = forwardAdj.get(current)
      if (!neighbors) continue
      for (const next of neighbors) {
        if (visited.has(next)) continue
        visited.add(next)
        const outcome = outcomeById.get(next)
        if (outcome) {
          const key = `${mid.id}->${outcome.id}`
          if (!midToOutcomeSeen.has(key)) {
            midToOutcomeSeen.add(key)
            midToOutcome.push({
              from: mid.id,
              to: outcome.id,
              tone: outcome.level === 'redline' ? 'critical' : outcome.level === 'warning' ? 'high' : 'guarded',
            })
          }
          // Continue BFS from warehouse/delivery so downstream hubs/warehouses (e.g. jafza -> gulf -> riyadh) also connect
          queue.push(next)
        } else if (!midIdSet.has(next) || nodeById.get(current)?.type === 'chokepoint' || nodeById.get(current)?.type === 'airspace') {
          // Traverse through intermediate nodes (e.g. chokepoint -> port -> warehouse)
          queue.push(next)
        }
      }
    }
  }

  // Fallback: if a lane has no direct midNode link (e.g. carrier with empty anchors), connect via event anchors -> direct bottlenecks
  for (const lane of lanes) {
    const hasOut = laneToMid.some(link => link.from === lane.id)
    if (!hasOut) {
      const eventAnchors = new Set(
        lane.eventIds.flatMap(eid => {
          const ev = selectedEvents.find(e => e.id === eid)
          return ev ? [...ev.avoidance, ...ev.anchors] : []
        }),
      )
      for (const mid of midNodes) {
        if (mid.direct && mid.node.anchors.some(a => eventAnchors.has(a))) {
          const key = `${lane.id}->${mid.id}`
          if (!laneToMidSeen.has(key)) {
            laneToMidSeen.add(key)
            laneToMid.push({ from: lane.id, to: mid.id, tone: 'high' })
          }
        }
      }
    }
  }

  const atRiskWarehouses = exposedOutcomes.filter(
    item => item.level === 'redline' || item.level === 'warning',
  ).length

  return {
    events,
    lanes,
    midNodes,
    outcomes: exposedOutcomes,
    eventToLane,
    laneToMid,
    midToOutcome,
    summary: {
      eventCount: events.length,
      laneCount: lanes.length,
      midCount: midNodes.length,
      outcomeCount: exposedOutcomes.length,
      atRiskWarehouses,
    },
  }
}

export function traceConnectedChain(
  model: RiskPropagationModel,
  focus: { column: 'event' | 'lane' | 'mid' | 'outcome'; id: string } | null,
): {
  events: Set<string>
  lanes: Set<string>
  mids: Set<string>
  outcomes: Set<string>
  eventToLane: Set<string>
  laneToMid: Set<string>
  midToOutcome: Set<string>
} | null {
  if (!focus) return null

  const events = new Set<string>()
  const lanes = new Set<string>()
  const mids = new Set<string>()
  const outcomes = new Set<string>()
  const eventToLane = new Set<string>()
  const laneToMid = new Set<string>()
  const midToOutcome = new Set<string>()

  const linkKey = (link: PropagationLink) => `${link.from}->${link.to}`

  if (focus.column === 'event') {
    events.add(focus.id)
    for (const l of model.eventToLane) {
      if (l.from === focus.id) {
        lanes.add(l.to)
        eventToLane.add(linkKey(l))
      }
    }
    for (const l of model.laneToMid) {
      if (lanes.has(l.from)) {
        mids.add(l.to)
        laneToMid.add(linkKey(l))
      }
    }
    for (const l of model.midToOutcome) {
      if (mids.has(l.from)) {
        outcomes.add(l.to)
        midToOutcome.add(linkKey(l))
      }
    }
  } else if (focus.column === 'lane') {
    lanes.add(focus.id)
    for (const l of model.eventToLane) {
      if (l.to === focus.id) {
        events.add(l.from)
        eventToLane.add(linkKey(l))
      }
    }
    for (const l of model.laneToMid) {
      if (l.from === focus.id) {
        mids.add(l.to)
        laneToMid.add(linkKey(l))
      }
    }
    for (const l of model.midToOutcome) {
      if (mids.has(l.from)) {
        outcomes.add(l.to)
        midToOutcome.add(linkKey(l))
      }
    }
  } else if (focus.column === 'mid') {
    mids.add(focus.id)
    for (const l of model.laneToMid) {
      if (l.to === focus.id) {
        lanes.add(l.from)
        laneToMid.add(linkKey(l))
      }
    }
    for (const l of model.eventToLane) {
      if (lanes.has(l.to)) {
        events.add(l.from)
        eventToLane.add(linkKey(l))
      }
    }
    for (const l of model.midToOutcome) {
      if (l.from === focus.id) {
        outcomes.add(l.to)
        midToOutcome.add(linkKey(l))
      }
    }
  } else if (focus.column === 'outcome') {
    outcomes.add(focus.id)
    for (const l of model.midToOutcome) {
      if (l.to === focus.id) {
        mids.add(l.from)
        midToOutcome.add(linkKey(l))
      }
    }
    for (const l of model.laneToMid) {
      if (mids.has(l.to)) {
        lanes.add(l.from)
        laneToMid.add(linkKey(l))
      }
    }
    for (const l of model.eventToLane) {
      if (lanes.has(l.to)) {
        events.add(l.from)
        eventToLane.add(linkKey(l))
      }
    }
  }

  return { events, lanes, mids, outcomes, eventToLane, laneToMid, midToOutcome }
}
