import { pair } from '../i18n'
import type { EntityType, Language, Localized, OntologyGraph, OntologyNode, RiskEvent, SimulationResult } from '../types'

export const entityTypeLabels: Record<EntityType, Localized> = {
  supply: pair('供应中心', 'Supply center'),
  delivery: pair('交付中心', 'Delivery center'),
  warehouse: pair('仓库', 'Warehouse'),
  carrier: pair('承运商', 'Carrier'),
  clearance: pair('清关资源', 'Clearance'),
  hub: pair('港口与机场', 'Port & airport'),
  bottleneck: pair('咽喉与空域', 'Chokepoint & FIR'),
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
  conservative: pair('保守守底线', 'Conservative'),
  balanced: pair('稳健平衡', 'Balanced'),
  aggressive: pair('激进抢先手', 'Aggressive'),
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
  // Exposure runs from the bottleneck back to its operator or hub. Replenishment follows cargo flow.
  for (const edge of graph.edges) {
    if (edge.type === 'EXPOSED_TO' && direct.has(edge.target)) affected.add(edge.source)
  }
  const freight = graph.edges.filter(edge => edge.type === 'REPLENISHES' || edge.type === 'TRANSFERS_TO')
  let changed = true
  while (changed) {
    changed = false
    for (const edge of freight) {
      if (affected.has(edge.source) && !affected.has(edge.target)) {
        affected.add(edge.target)
        changed = true
      }
    }
  }
  return { direct, affected }
}
