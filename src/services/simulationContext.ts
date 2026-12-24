import { pair } from '../i18n'
import type { EntityType, Language, Localized, OntologyGraph, OntologyNode, RiskEvent, SimulationResult } from '../types'

export const entityTypeLabels: Record<EntityType, Localized> = {
  factory: pair('供应中心', 'Factory'),
  port: pair('口岸', 'Port'),
  hub: pair('交付中心', 'Hub'),
  warehouse: pair('仓库', 'Warehouse'),
  consolidation_warehouse: pair('集拼仓', 'Consolidation Warehouse'),
  market: pair('市场', 'Market'),
  product: pair('产品', 'Product'),
  logistics_service: pair('物流服务', 'Logistics Service'),
  backup_provider: pair('备选服务商', 'Backup Provider'),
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

export function buildDefaultScenarioBrief(events: RiskEvent[], laneIds: string[], lang: Language): string {
  if (lang === 'en') {
    const eventLines = events.length
      ? events.map((event, idx) => `${idx + 1}. ${event.title.en}`)
      : ['1. No active disruption events selected; running a baseline routine replenishment check.']
    const laneText = laneIds.length
      ? laneIds.join(', ')
      : 'No direct OD lane exposure triggered'
    return [
      'I. Core Question',
      'Evaluate multi-round node game dynamics, warehouse safety-stock depletion, and contingency switching feasibility and cost boundaries under current Middle East & Africa corridor disruptions.',
      '',
      'II. Background',
      '1. The South China supply center (FAC_SZ) replenishes Dubai JAFZA, Riyadh, and Cairo delivery networks via the Strait of Hormuz, Red Sea–Bab el-Mandeb, and Middle East FIR airspace.',
      '2. During the winter peak project delivery window, concentrated P1 telecom and energy-storage replenishment demand tightens warehouse buffer capacity.',
      '',
      'III. Current Events',
      ...eventLines,
      '',
      'IV. Impact Scope',
      `1. Impacted OD lanes: ${laneText}.`,
      '2. Connected network nodes: Strait of Hormuz, Red Sea–Bab el-Mandeb, and key Middle East airspace propagating to Jebel Ali, Jeddah, Fujairah, Salalah, and Dubai/Riyadh/Cairo warehouses.',
      '',
      'V. Discussion Points',
      '1. Trigger conditions and coordination order for outside-Gulf port switching (Fujairah / Salalah) and freighter capacity locking.',
      '2. Capacity and budget prioritization between P1 split-order protection and contracted ocean sailings for routine cargo.',
      '3. Trade-offs among lead-time recovery, freight surcharges, and warehouse safety-stock floors.',
      '',
      'VI. Boundaries',
      '1. Scoped to modeled ontology nodes and 3 simulation rounds (T+48h / T+7d / T+14d).',
      '2. Excludes unmodeled carriers, sudden geopolitical settlements, and multi-quarter CapEx expansion.',
    ].join('\n')
  }
  const eventLines = events.length
    ? events.map((event, idx) => `${idx + 1}. ${event.title.zh}`)
    : ['1. 当前未勾选具体扰动事件，按常规补货基线开展巡检推演。']
  const laneText = laneIds.length
    ? laneIds.join('、')
    : '暂未触发直接受影响 OD 线路'
  return [
    '一、核心问题',
    '评估当前中东非走廊扰动下，各供应链节点在多轮博弈中的策略演化、仓网安全库存水位变化，以及应急通道切换的可行性与成本边界。',
    '',
    '二、情景背景',
    '1. 华南供应中心（FAC_SZ）经霍尔木兹海峡、红海—曼德海峡及中东 FIR 空域，向迪拜 JAFZA、利雅得与开罗交付网络持续补货。',
    '2. 当前正值冬季重点工程交付窗口，P1 通信与储能模组存在集中补货需求，仓网缓冲空间承压。',
    '',
    '三、本次事件',
    ...eventLines,
    '',
    '四、影响范围',
    `1. 受影响 OD 线路：${laneText}。`,
    '2. 关联网络节点：霍尔木兹海峡、红海—曼德海峡与中东主要空域，传导至杰贝阿里、吉达、富查伊拉、塞拉莱及迪拜/利雅得/开罗仓网。',
    '',
    '五、讨论要点',
    '1. 湾外口岸切换（富查伊拉/塞拉莱）与全货机运力锁定的触发条件及协同顺序。',
    '2. P1 核心订单拆单保供与常规货长约海运排期之间的舱位与预算优先级取舍。',
    '3. 替代路径的时效恢复幅度、附加运价与各仓安全库存红线之间的综合平衡。',
    '',
    '六、推演边界',
    '1. 仅围绕知识图谱已建模节点与三轮推演窗口（T+48h / T+7d / T+14d）展开多主体交互。',
    '2. 不引入未建模承运商、地缘局势突变和谈或跨季度重资产扩建等外部假设。',
  ].join('\n')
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
