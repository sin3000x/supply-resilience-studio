/**
 * MiroFish 三文件输入（A 事件 / B 图谱 / C 人设快照）严格类型定义
 * 对应《接口字段说明（极简版）》
 */

// ---------------------------------------------------------------------------
// 通用枚举与映射
// ---------------------------------------------------------------------------

export type MirofishNodeType =
  | '供应中心'
  | '口岸'
  | '交付中心'
  | '仓库'
  | '集拼仓'
  | '市场'
  | '产品'
  | '物流服务'
  | '备选服务商'
  | '海峡运河'
  | '空域'

export type MirofishAgentEntityType =
  | '供应中心'
  | '交付中心'
  | '仓库'
  | '集拼仓'
  | '市场'
  | '物流服务'
  | '备选服务商'

export const MIROFISH_AGENT_ENTITY_TYPES: readonly MirofishAgentEntityType[] = [
  '供应中心',
  '交付中心',
  '仓库',
  '集拼仓',
  '市场',
  '物流服务',
  '备选服务商',
] as const

export type MirofishEnglishClass =
  | 'Factory'
  | 'Port'
  | 'Hub'
  | 'Warehouse'
  | 'ConsolidationWarehouse'
  | 'Market'
  | 'Product'
  | 'LogisticsService'
  | 'BackupProvider'
  | 'Chokepoint'
  | 'Airspace'

export type StudioEntityType =
  | 'factory'
  | 'port'
  | 'hub'
  | 'warehouse'
  | 'consolidation_warehouse'
  | 'market'
  | 'product'
  | 'logistics_service'
  | 'backup_provider'
  | 'chokepoint'
  | 'airspace'

export const MIROFISH_NODE_TYPE_MAP: Record<
  MirofishNodeType,
  { englishClass: MirofishEnglishClass; studioType: StudioEntityType; isAgent: boolean }
> = {
  供应中心: { englishClass: 'Factory', studioType: 'factory', isAgent: true },
  口岸: { englishClass: 'Port', studioType: 'port', isAgent: false },
  交付中心: { englishClass: 'Hub', studioType: 'hub', isAgent: true },
  仓库: { englishClass: 'Warehouse', studioType: 'warehouse', isAgent: true },
  集拼仓: { englishClass: 'ConsolidationWarehouse', studioType: 'consolidation_warehouse', isAgent: true },
  市场: { englishClass: 'Market', studioType: 'market', isAgent: true },
  产品: { englishClass: 'Product', studioType: 'product', isAgent: false },
  物流服务: { englishClass: 'LogisticsService', studioType: 'logistics_service', isAgent: true },
  备选服务商: { englishClass: 'BackupProvider', studioType: 'backup_provider', isAgent: true },
  海峡运河: { englishClass: 'Chokepoint', studioType: 'chokepoint', isAgent: false },
  空域: { englishClass: 'Airspace', studioType: 'airspace', isAgent: false },
}

export type MirofishEdgeType =
  | 'SUPPLIES'
  | 'STOCKS'
  | 'OPERATED_BY'
  | 'DEPENDS_ON'
  | 'CONTRACTS'
  | 'EXPOSED_TO'

export type MirofishStance = 'supportive' | 'neutral' | 'opposing' | 'observer'
export type MirofishMbti = 'ESTJ' | 'ISTJ' | 'ISFJ' | 'ESFJ' | 'ISTP'

// ---------------------------------------------------------------------------
// 文件 A：evidence_fictional_dubai_v1.json（事件）
// ---------------------------------------------------------------------------

export interface MirofishEvidenceImpact {
  direction: 'negative' | 'neutral' | 'positive'
  severity: 'low' | 'medium' | 'high'
  duration_days?: number
  delay_weeks?: number
  delay_days?: number
  demand_delta_pct?: number
  stop_days?: number
  capacity_multiplier?: number
}

export interface MirofishEvidenceItem {
  evidence_id: string
  fictional: boolean
  source_type: 'external_event' | 'manual_note'
  source_ref: string
  title: string
  event_date: string // YYYY-MM-DD
  summary: string
  confidence: number
  applies_to: {
    entity_ids: string[]
    entity_types: MirofishNodeType[]
  }
  status: 'active'
  ttl_days: number | null
  impact: MirofishEvidenceImpact
}

export interface MirofishEvidenceFile {
  fictional: boolean
  disclaimer: string
  items: MirofishEvidenceItem[]
}

// ---------------------------------------------------------------------------
// 文件 B：supply_network_mini_demo_dubai_v1.2.4_CN_fictional_evidence.json（图谱）
// ---------------------------------------------------------------------------

export interface FactoryProps {
  name: string
  country: string
  city: string
  capacity_per_week: number
  responsibilities: string[]
  profile_ref: string
}

export interface PortMember {
  code: string | null
  name: string
  share_2026?: number
}

export interface PortProps {
  name: string
  country: string
  city: string
  mode: 'air' | 'sea'
  port_role: 'origin' | 'destination'
  code: string | null
  code_system: 'IATA' | 'UN/LOCODE'
  members: PortMember[] | null
  capacity_per_week: number
  sea_area: string | null
  outside_hormuz: boolean | null
  note: string | null
  legacy_ids: string[] | null
  source_id: string | null
}

export interface HubProps {
  name: string
  country: string
  city: string
  hub_code: string
  throughput_per_week: number
  initial_available_stock: number
  responsibilities: string[]
  profile_ref: string
}

export interface WarehouseProps {
  name: string
  country: string
  city: string
  warehouse_code: string
  weekly_demand: number
  fulfillment: 'via_hub' | 'direct'
  fallback_fulfillment?: 'direct'
  fallback_switch?: 'SW_SA_DIRECT' | 'SW_GCC_DIRECT'
  fallback_trigger?: string
}

export interface ProductProps {
  name: string
  sku_code: string
  unit_price_eur: number
  transfer_price_eur: number
  priority: 'P1' | 'P2' | 'P3'
  contains_battery: boolean
}

export type LogisticsServiceType =
  | '综合协调'
  | '空运承运'
  | '海运承运'
  | '区域配送'
  | '出口清关'
  | '进口清关'
  | '场站作业'

export interface LogisticsServiceProps {
  name: string
  service_type: LogisticsServiceType
  country: string
  city: string
  service: string
  risk_exposure: string
  note: string | null
  profile_ref: string | null
}

export interface ChokepointProps {
  name: string
  kind: '海峡' | '运河'
  region: string
  note: string
  source_id: string | null
}

export interface AirspaceProps {
  name: string
  kind: '空域'
  region: string
  note: string
  source_id: string
}

export interface ConsolidationWarehouseProps {
  name: string
  country?: string
  region?: string
  city?: string
  note?: string | null
  [key: string]: unknown
}

export interface MarketProps {
  name: string
  country?: string
  region?: string
  city?: string
  note?: string | null
  [key: string]: unknown
}

export interface BackupProviderProps {
  name: string
  country?: string
  region?: string
  city?: string
  note?: string | null
  [key: string]: unknown
}

export type MirofishNodePropsByType = {
  供应中心: FactoryProps
  口岸: PortProps
  交付中心: HubProps
  仓库: WarehouseProps
  集拼仓: ConsolidationWarehouseProps
  市场: MarketProps
  产品: ProductProps
  物流服务: LogisticsServiceProps
  备选服务商: BackupProviderProps
  海峡运河: ChokepointProps
  空域: AirspaceProps
}

export type MirofishGraphNode = {
  [K in MirofishNodeType]: {
    id: string
    type: K
    summary: string
    props: MirofishNodePropsByType[K]
  }
}[MirofishNodeType]

export interface SuppliesEdgeProps {
  tier: 'main'
  mode: 'road' | 'air' | 'sea'
  lead_time_weeks: number
  capacity_per_week: number
  transport_cost_eur_per_box: number
  via_chokepoints: string[]
  via_airspace: string[]
  normal_share_of_hub_inbound: number | null
  surge_capacity_per_week: number | null
  playbook_leg: string
  value_provenance: string
}

export interface StocksEdgeProps {
  on_hand: number
  weekly_demand: number
  safety_stock: number
}

export interface OperatedByEdgeProps {
  note: string | null
}

export interface DependsOnEdgeProps {
  dependency: string
  criticality: 'critical' | 'high'
  single_source: boolean
  failure_impact: string
}

export interface ContractsEdgeProps {
  scope: string
  source_id: string
}

export interface ExposedToEdgeProps {
  basis: string
  derived_from: string // SUPPLIES_<from>_<to>
}

export type MirofishEdgePropsByType = {
  SUPPLIES: SuppliesEdgeProps
  STOCKS: StocksEdgeProps
  OPERATED_BY: OperatedByEdgeProps
  DEPENDS_ON: DependsOnEdgeProps
  CONTRACTS: ContractsEdgeProps
  EXPOSED_TO: ExposedToEdgeProps
}

export type MirofishGraphEdge = {
  [K in MirofishEdgeType]: {
    id: string // "<type>_<from>_<to>"
    type: K
    from: string
    to: string
    fact: string
    props: MirofishEdgePropsByType[K]
  }
}[MirofishEdgeType]

export interface MirofishDecisionRecord {
  id: string
  decision: string
  by: string
  on: string
}

export interface MirofishMeta {
  name: string
  version: string
  source: string
  llm_allowed: boolean
  disclaimer: string
  units: {
    quantity: string
    time: string
    price: string
  }
  value_provenance: string
  assumptions: string
  decisions: MirofishDecisionRecord[]
  external_risk_note: string
  agent_policy: string
  edit_notes: string[]
  sidecars: {
    route_playbook: string
    scenarios: string
    profiles: string
    evidence: string
    activation_sequence: string
  }
  changes: string
  fictional_evidence: boolean
  fictional_evidence_note: string
}

export interface MirofishOntologyProperty {
  name: string
  dtype: 'string' | 'number' | 'list' | 'boolean'
  enum?: string[]
}

export interface MirofishOntologyNodeType {
  type: MirofishNodeType
  label: string
  agent: boolean
  properties: MirofishOntologyProperty[]
}

export interface MirofishOntologyEdgeType {
  type: MirofishEdgeType
  from: string
  to: string
  properties: MirofishOntologyProperty[]
  derived_from?: string
}

export interface MirofishOntology {
  node_types: MirofishOntologyNodeType[]
  edge_types: MirofishOntologyEdgeType[]
}

export interface MirofishEvidencePackage {
  schema_version: 'embedded_evidence_v1'
  fictional: boolean
  items: MirofishEvidenceItem[]
  sha256: string
}

export interface MirofishGraphFile {
  meta: MirofishMeta
  graph: {
    nodes: MirofishGraphNode[]
    edges: MirofishGraphEdge[]
  }
  ontology: MirofishOntology
  episodes: unknown[]
  profile_evidence_package: MirofishEvidencePackage
}

// ---------------------------------------------------------------------------
// 文件 C：snap_22f33fa3e873.json（人设快照）
// ---------------------------------------------------------------------------

export interface MirofishStableContent {
  name: string
  user_name: string
  bio: string
  persona: string
  karma: number
  friend_count: number
  follower_count: number
  statuses_count: number
  age: number
  gender: 'other'
  mbti: MirofishMbti
  country: string
  profession: string
  interested_topics: string[]
  evidence_refs: string[]
  review: string | null
  review_required: boolean
}

export interface MirofishScenarioOverlay {
  stance: MirofishStance
  sentiment_bias: number
  activity_level: number
  active_hours: number[]
}

export interface MirofishQualityCheck {
  passed: boolean
  score: number
  failed_checks: string[]
  warnings: string[]
}

export interface MirofishQuality extends MirofishQualityCheck {
  generation_attempts: MirofishQualityCheck[]
}

export interface MirofishProfile {
  agent_id: number
  node_id: string
  entity_key: string // graph_fingerprint[:12] + ":" + node_id
  entity_uuid: string // UUID(36)
  entity_type: MirofishAgentEntityType
  unstable_id: boolean
  stable_version_id: string
  version: number
  content_hash: string // 64hex
  profile_key: string // 64hex
  source: 'cache'
  origin_source: 'llm'
  cache_hit: boolean
  degraded: boolean
  template_id: string
  evidence_refs: string[]
  matched_evidence: string[]
  stable_content: MirofishStableContent
  scenario_overlay: MirofishScenarioOverlay
  quality: MirofishQuality
}

export interface MirofishSnapshotFile {
  snapshot_id: string
  graph_fingerprint: string // 64hex
  created_at: string // ISO8601
  strategy: 'cache_first'
  prompt_version: 'profile_prompt_v9'
  profiles: MirofishProfile[]
  composition: {
    reused: number
    generated: number
    degraded: number
  }
  simulation_id: string
  parent_snapshot_id: string | null
  operation: 'runtime-compilation'
  requirement_hash: string // 64hex
}
