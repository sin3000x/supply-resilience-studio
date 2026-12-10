import { pair } from '../i18n'
import type { EntityType, Language, Localized, OntologyGraph, OntologyNode, RiskEvent, SimulationResult } from '../types'

export const entityTypeLabels: Record<EntityType, Localized> = {
  factory: pair('供应中心', 'Factory'),
  port: pair('口岸', 'Port'),
  hub: pair('交付中心', 'Hub'),
  warehouse: pair('仓库', 'Warehouse'),
  product: pair('产品', 'Product'),
  logistics_service: pair('物流服务', 'Logistics Service'),
  chokepoint: pair('海峡运河', 'Chokepoint'),
  airspace: pair('空域', 'Airspace'),
}

export const simulationTracks = {
  baseline: pair('基准演化', 'Baseline evolution'),
  proactive: pair('主动应对', 'Proactive response'),
  compound: pair('极端叠加', 'Compound shock'),
}
export const likelihoodLabels = { high: pair('高', 'High'), medium: pair('中', 'Medium'), low: pair('低', 'Low') }
export const pressureLabels = { ...likelihoodLabels, extreme: pair('极高', 'Extreme') }
export const inventoryLabels = {
  healthy: pair('健康', 'Healthy'), warning: pair('预警', 'Warning'), redline: pair('触及红线', 'At safety floor'),
}
export const stanceLabels = {
  supportive: pair('积极协同 (supportive)', 'Supportive'),
  neutral: pair('稳健中立 (neutral)', 'Neutral'),
  opposing: pair('保守谨慎 (opposing)', 'Opposing'),
  observer: pair('观察等待 (observer)', 'Observer'),
}
export const activeBranch = (result: SimulationResult | null, id: string) =>
  result?.rounds.flatMap(round => round.branches).find(branch => branch.id === id)
  ?? result?.rounds.at(-1)?.branches.find(branch => branch.track === 'baseline')

export function formatDelay([min, max]: [number, number], lang: Language) {
  const days = min === max ? String(min) : `${min}–${max}`
  return `${max ? '+' : ''}${days}${lang === 'zh' ? ' 天' : ' d'}`
}

export function nodeLanes(graph: OntologyGraph, node: OntologyNode) {
  return [...new Set(graph.edges.flatMap(edge => edge.source === node.id || edge.target === node.id ? edge.lanes : []))]
}

export function networkExposure(graph: OntologyGraph, events: RiskEvent[]) {
  const anchors = new Set(events.flatMap(event => [...event.anchors, ...event.avoidance]))
  const direct = new Set(graph.nodes.filter(node => node.anchors.some(anchor => anchors.has(anchor))).map(node => node.id))
  const affected = new Set(direct)
  // Exposure runs from chokepoint/airspace back to exposed ports.
  for (const edge of graph.edges) {
    if (edge.type === 'EXPOSED_TO' && direct.has(edge.target)) affected.add(edge.source)
  }
  // Freight flows downstream via SUPPLIES edges.
  const supplies = graph.edges.filter(edge => edge.type === 'SUPPLIES')
  let changed = true
  while (changed) {
    changed = false
    for (const edge of supplies) {
      if (affected.has(edge.source) && !affected.has(edge.target)) {
        affected.add(edge.target)
        changed = true
      }
    }
  }
  // Operational dependencies and stocked products propagate one hop from affected ports/hubs/warehouses.
  for (const edge of graph.edges) {
    if ((edge.type === 'DEPENDS_ON' || edge.type === 'OPERATED_BY') && affected.has(edge.source)) {
      affected.add(edge.target)
    }
    if (edge.type === 'STOCKS' && affected.has(edge.source)) {
      affected.add(edge.target)
    }
  }
  return { direct, affected }
}
