import { pair as p } from '../i18n'
import type {
  AgentPersona,
  Anchor,
  Localized,
  OntologyGraph,
  OntologyNode,
  ReferenceLane,
  ResolvedEvidenceRef,
} from '../types'
import {
  MIROFISH_AGENT_ENTITY_TYPES,
  MIROFISH_NODE_TYPE_MAP,
  type MirofishEvidenceFile,
  type MirofishEvidenceItem,
  type MirofishGraphFile,
  type MirofishGraphNode,
  type MirofishNodeType,
  type MirofishSnapshotFile,
} from '../types/mirofish'
import { entityTypeLabels } from './simulationContext'

export interface PersonaActionTemplate {
  redLine: Localized
  constraint: Localized
  actions: [Localized, Localized, Localized]
}

export interface MirofishStudioOverlay {
  countryEnMap?: Record<string, string>
  nodeEnNames?: Record<string, string>
  nodeAnchors?: Record<string, string[]>
  warehouseInventoryAnchors?: Record<string, string>
  nodeGridCoords?: Record<string, [number, number]>
  personaTemplates?: Record<string, PersonaActionTemplate>
}

export interface MirofishDatasetInput {
  evidence: MirofishEvidenceFile
  graph: MirofishGraphFile
  snapshot: MirofishSnapshotFile
  overlay?: MirofishStudioOverlay
}

export interface MirofishAdapterContext {
  anchors: Record<string, Anchor>
  lanes: ReferenceLane[]
  sites: Record<string, string>
}

const DEFAULT_COUNTRY_EN: Record<string, string> = {
  中国: 'China',
  阿联酋: 'United Arab Emirates',
  沙特阿拉伯: 'Saudi Arabia',
  阿曼: 'Oman',
  埃及: 'Egypt',
  中东非: 'MEA',
  波斯湾: 'Persian Gulf',
  红海: 'Red Sea',
  '红海-地中海': 'Red Sea–Med',
  中东: 'Middle East',
}

export function stripEvidencePrefix(ref: string, packageSha256 = ''): string {
  if (!packageSha256) return ref
  const prefix = `embedded_${packageSha256.slice(0, 20)}_`
  return ref.startsWith(prefix) ? ref.slice(prefix.length) : ref
}

const ENGLISH_CLASS_TO_MAPPING = Object.fromEntries(
  Object.values(MIROFISH_NODE_TYPE_MAP).map(m => [m.englishClass.toLowerCase(), m]),
)

const FALLBACK_NODE_TYPE_MAPPING = {
  englishClass: 'LogisticsService' as const,
  studioType: 'logistics_service' as const,
  isAgent: true,
}

function resolveNodeTypeMapping(rawType: string | undefined) {
  if (!rawType) return FALLBACK_NODE_TYPE_MAPPING
  const exact = MIROFISH_NODE_TYPE_MAP[rawType as MirofishNodeType]
  if (exact) return exact
  const trimmed = rawType.trim()
  return (
    MIROFISH_NODE_TYPE_MAP[trimmed as MirofishNodeType] ??
    ENGLISH_CLASS_TO_MAPPING[trimmed.toLowerCase()] ??
    FALLBACK_NODE_TYPE_MAPPING
  )
}

function defaultColumnForNode(node: MirofishGraphNode): number {
  const props = (node.props ?? {}) as { port_role?: string }
  switch (node.type) {
    case '供应中心':
      return 0
    case '口岸':
      return props.port_role === 'origin' ? 1 : 5
    case '物流服务':
      return 2
    case '备选服务商':
      return 3
    case '海峡运河':
    case '空域':
      return 4
    case '交付中心':
      return 6
    case '集拼仓':
      return 7
    case '仓库':
      return 8
    case '产品':
      return 9
    case '市场':
      return 10
    default:
      return 6
  }
}

function inferNodeAnchors(node: MirofishGraphNode, anchorsCatalog: Record<string, Anchor>): string[] {
  const props = (node.props ?? {}) as unknown as Record<string, unknown>
  const candidates: string[] = []
  for (const key of ['source_id', 'code', 'hub_code', 'warehouse_code']) {
    const val = props[key]
    if (typeof val === 'string' && val.trim()) candidates.push(val.trim())
  }
  if (Array.isArray(props.legacy_ids)) {
    for (const id of props.legacy_ids) {
      if (typeof id === 'string' && id.trim()) candidates.push(id.trim())
    }
  }

  const matched: string[] = []
  for (const raw of candidates) {
    for (const candidate of [raw, `port:${raw}`, `airport:${raw}`, `city:${raw}`]) {
      if (anchorsCatalog[candidate] && !matched.includes(candidate)) {
        matched.push(candidate)
      }
    }
  }
  return matched
}

function nodeCountryLabel(node: MirofishGraphNode, countryEnMap: Record<string, string>): Localized {
  const props = (node.props ?? {}) as { country?: string; region?: string }
  const zh = props.country ?? props.region ?? '中东非'
  return p(zh, countryEnMap[zh] ?? zh)
}

function nodeConstraintLabel(node: MirofishGraphNode): Localized {
  const props = (node.props ?? {}) as {
    note?: string | null
    fallback_trigger?: string
    risk_exposure?: string
    contains_battery?: boolean
  }
  if (props.fallback_trigger) return p(props.fallback_trigger, `Fallback trigger: ${props.fallback_trigger}`)
  if (props.risk_exposure) return p(props.risk_exposure, `Risk exposure: ${props.risk_exposure}`)
  if (props.note) return p(props.note, props.note)
  if (typeof props.contains_battery === 'boolean') {
    return props.contains_battery
      ? p('含锂电池（DG），空运配载受适航限制', 'Contains lithium battery (DG); airfreight subject to restrictions')
      : p('非带电核心 SKU，可走全货机应急通道', 'Non-DG critical SKU; eligible for emergency freighter uplift')
  }
  return p('受标准运营时窗与合规单证约束', 'Subject to standard operating windows and customs filings')
}

function synthesizePersonaTemplate(
  node: OntologyNode,
  bio: string,
  profession: string,
  topics: string[],
): PersonaActionTemplate {
  const responsibilities = Array.isArray(node.props?.responsibilities)
    ? (node.props.responsibilities as string[]).slice(0, 2).join('、')
    : ''
  const topicText = topics.slice(0, 2).join(' / ') || profession

  const redLine = responsibilities
    ? p(`严守核心职责底线：${responsibilities}。`, `Protect core mandate: ${responsibilities}.`)
    : p(`保障 ${node.name.zh} 核心履约与合规底线不被突破。`, `Protect ${node.name.en} core fulfillment and compliance floor.`)

  const constraint = p(
    bio || `${profession}，关注 ${topicText}。`,
    `${profession}; focused on ${topicText}.`,
  )

  const actions: [Localized, Localized, Localized] = [
    p(`维持 ${node.name.zh} 基线作业节奏，暂缓高风险通道发运`, `Hold ${node.name.en} baseline operations and pause exposed dispatches`),
    p(`围绕 ${topicText} 启动局部调拨与替代路由评估`, `Initiate targeted allocation and fallback routing around ${topicText}`),
    p(`全量激活 ${node.name.zh} 应急协同预案并锁定替代运力`, `Activate full ${node.name.en} contingency plan and lock alternate capacity`),
  ]

  return { redLine, constraint, actions }
}

/**
 * 将 MiroFish 三份标准 JSON（A 事件 / B 图谱 / C 人设快照）及可选前端 overlay
 * 投影为 Studio 运行时所需的 OntologyGraph 与 AgentPersona[]。
 */
export function adaptMirofishDataset(
  input: MirofishDatasetInput,
  context: MirofishAdapterContext,
): { ontology: OntologyGraph; personas: AgentPersona[] } {
  const { evidence, graph, snapshot, overlay = {} } = input
  const countryEnMap = { ...DEFAULT_COUNTRY_EN, ...overlay.countryEnMap }

  // Pre-compute multi-column wrapped & vertically centered grid coords for nodes without overlay positions
  const MAX_ROWS_PER_COL = 6
  const autoGridCoords = new Map<string, [number, number]>()
  const buckets = new Map<number, MirofishGraphNode[]>()
  for (const node of graph.graph.nodes) {
    if (overlay.nodeGridCoords?.[node.id]) continue
    const bucket = defaultColumnForNode(node)
    const list = buckets.get(bucket)
    if (list) list.push(node)
    else buckets.set(bucket, [node])
  }
  const columns: MirofishGraphNode[][] = []
  for (const bucket of [...buckets.keys()].sort((a, b) => a - b)) {
    const group = buckets.get(bucket)!
    const subCols = Math.ceil(group.length / MAX_ROWS_PER_COL)
    const rowsPerSubCol = Math.ceil(group.length / subCols)
    for (let s = 0; s < subCols; s++) {
      columns.push(group.slice(s * rowsPerSubCol, (s + 1) * rowsPerSubCol))
    }
  }
  const maxRows = columns.reduce((max, col) => Math.max(max, col.length), 1)
  columns.forEach((colNodes, colIdx) => {
    const rowOffset = ((maxRows - colNodes.length) / 2) * 1.15
    colNodes.forEach((node, rowIdx) => {
      autoGridCoords.set(node.id, [colIdx, 0.5 + rowOffset + rowIdx * 1.15])
    })
  })

  const projectedNodes: OntologyNode[] = graph.graph.nodes.map(node => {
    const props = (node.props ?? {}) as unknown as Record<string, unknown>
    const mapping = resolveNodeTypeMapping(node.type)
    const coords = overlay.nodeGridCoords?.[node.id] ?? autoGridCoords.get(node.id) ?? [0, 0.5]
    const [col, row] = coords
    const zhName = typeof props.name === 'string' && props.name.trim() ? props.name : node.id
    const enName = overlay.nodeEnNames?.[node.id] ?? zhName
    const anchors = overlay.nodeAnchors?.[node.id] ?? inferNodeAnchors(node, context.anchors)
    const inventoryAnchor =
      overlay.warehouseInventoryAnchors?.[node.id] ??
      (node.type === '仓库' || node.type === '集拼仓'
        ? anchors.find(a => a.startsWith('city:') || a.startsWith('port:'))
        : undefined)

    return {
      id: node.id,
      type: mapping.studioType,
      rawType: node.type,
      name: p(zhName, enName),
      country: nodeCountryLabel(node, countryEnMap),
      capability: p(node.summary, `${enName} (${mapping.englishClass})`),
      constraint: nodeConstraintLabel(node),
      summary: node.summary,
      props,
      isAgentEligible: mapping.isAgent,
      anchors,
      inventoryAnchor,
      position: [90 + col * 186, 54 + row * 98],
    }
  })

  const nodeLookup = new Map(projectedNodes.map(n => [n.id, n]))

  const routeAnchors = context.lanes.map(lane => ({
    id: lane.id,
    anchors: new Set([
      context.sites[lane.origin],
      context.sites[lane.destination],
      ...Object.values(lane.modes).flatMap(mode => mode.paths.flatMap(path => path.anchors)),
    ]),
  }))

  const fictionalDisclaimer =
    evidence.disclaimer || graph.meta.fictional_evidence_note || graph.meta.disclaimer || ''

  const ontology: OntologyGraph = {
    nodes: projectedNodes,
    edges: graph.graph.edges.map(edge => {
      const from = nodeLookup.get(edge.from)
      const to = nodeLookup.get(edge.to)
      const laneIds =
        from && to
          ? routeAnchors
              .filter(route => {
                const matchesFrom = from.anchors.some(anchor => route.anchors.has(anchor))
                const matchesTo = to.anchors.some(anchor => route.anchors.has(anchor))
                return from.anchors.length && to.anchors.length ? matchesFrom && matchesTo : matchesFrom || matchesTo
              })
              .map(route => route.id)
          : []
      return {
        id: edge.id,
        source: edge.from,
        target: edge.to,
        type: edge.type,
        fact: edge.fact,
        props: edge.props as unknown as Record<string, unknown>,
        lanes: laneIds,
      }
    }),
    meta: graph.meta,
    graphFingerprint: snapshot.graph_fingerprint,
    evidencePackage: graph.profile_evidence_package,
    fictionalDisclaimer,
  }

  // 对齐规则 ②：优先从 File A 建索引，缺失时回退到 File B 的 profile_evidence_package.items
  const evidenceById = new Map<string, MirofishEvidenceItem>()
  for (const item of graph.profile_evidence_package?.items ?? []) {
    evidenceById.set(item.evidence_id, item)
  }
  for (const item of evidence.items ?? []) {
    evidenceById.set(item.evidence_id, item)
  }

  const pkgSha256 = graph.profile_evidence_package?.sha256 ?? ''
  const allowedAgentTypes = new Set<MirofishNodeType>(MIROFISH_AGENT_ENTITY_TYPES)

  // 对齐规则 ⑤：运行时用 entity_types 过滤，不读 ontology.agent；并跳过图谱中不存在的悬空 node_id
  const personas: AgentPersona[] = snapshot.profiles
    .filter(profile => allowedAgentTypes.has(profile.entity_type) && nodeLookup.has(profile.node_id))
    .map(profile => {
      const node = nodeLookup.get(profile.node_id)!
      const typeLabel =
        entityTypeLabels[node.type] ?? p(String(node.rawType ?? node.type), String(node.rawType ?? node.type))
      const tpl =
        overlay.personaTemplates?.[profile.node_id] ??
        synthesizePersonaTemplate(
          node,
          profile.stable_content.bio,
          profile.stable_content.profession,
          profile.stable_content.interested_topics,
        )

      const resolvedEvidence: ResolvedEvidenceRef[] = profile.evidence_refs
        .map((ref, idx) => {
          const evId = stripEvidencePrefix(ref, pkgSha256)
          const item = evidenceById.get(evId)
          return item ? { index: idx + 1, ref, item } : null
        })
        .filter((entry): entry is ResolvedEvidenceRef => entry !== null)

      return {
        id: profile.node_id,
        entityId: profile.node_id,
        role: node.name,
        organization: p(`${node.country.zh} · ${typeLabel.zh}`, `${node.country.en} · ${typeLabel.en}`),
        stance: profile.scenario_overlay.stance,
        historicalBasis: p(profile.stable_content.persona, profile.stable_content.bio),
        strategicRedLines: [tpl.redLine],
        constraints: [tpl.constraint, node.constraint],
        actionSpace: tpl.actions,
        enabled: true,
        agentId: profile.agent_id,
        entityKey: profile.entity_key,
        entityUuid: profile.entity_uuid,
        rawEntityType: profile.entity_type,
        snapshotId: snapshot.snapshot_id,
        promptVersion: snapshot.prompt_version,
        userName: profile.stable_content.user_name,
        mbti: profile.stable_content.mbti,
        profession: profile.stable_content.profession,
        bio: profile.stable_content.bio,
        personaText: profile.stable_content.persona,
        interestedTopics: profile.stable_content.interested_topics,
        evidenceRefs: profile.evidence_refs,
        resolvedEvidence,
        scenarioOverlay: profile.scenario_overlay,
        quality: profile.quality,
        cacheHit: profile.cache_hit,
        source: profile.source,
        originSource: profile.origin_source,
      }
    })

  return { ontology, personas }
}
