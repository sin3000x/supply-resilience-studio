import type { CompareRoute, RouteParamOverrides, RouteQuery } from './map/types'
import type {
  MirofishAgentEntityType,
  MirofishEdgeType,
  MirofishEvidenceItem,
  MirofishEvidencePackage,
  MirofishMbti,
  MirofishMeta,
  MirofishNodeType,
  MirofishQuality,
  MirofishScenarioOverlay,
  MirofishStance,
  StudioEntityType,
} from './types/mirofish'

export type Language = 'zh' | 'en'
export type Localized = Record<Language, string>
export type Theme = 'light' | 'dark' | 'system'
export type Stage = 1 | 2
export type Mode = 'sea' | 'air' | 'rail' | 'road' | 'sea-land' | 'sea-air' | 'local'
export type SegmentTransportMode = 'sea' | 'air' | 'road' | 'rail'
export interface PathResources {
  customs?: Record<string, string[]>
  segments?: Record<string, string[]>
}
export type Exposure = 'must' | 'main' | 'shared' | 'alt_only'
export type Channel = 'maritime' | 'policy' | 'weather' | 'market'
export type SourceCategory = 'world' | 'regional' | 'trade' | 'shipping' | 'official' | 'weather' | 'market'
export type Coordinates = [number, number]

export interface Anchor { id: string; kind: string; name: Localized; lon: number | null; lat: number | null; region: string | null; codes: Record<string, unknown> }
export type RouteRole = 'primary' | 'alternate' | 'secondary_alternate'
export interface ReferencePath { id: string; role: RouteRole; anchors: string[]; resources?: PathResources }
export interface LaneMode { confidence: string; anchor_exposure: Partial<Record<string, Exposure>>; paths: ReferencePath[] }
export interface ReferenceLane {
  id: string
  origin: string
  destination: string
  modes: Partial<Record<Mode, LaneMode>>
}
export interface LaneImpact { id: string; mode: Mode; exposure: Exposure }
export type RiskScoreFactorKey = 'H' | 'C_event' | 'T' | 'E'
export interface RiskScoreFactor { value: number; rationale: Localized }
export interface RiskScoreBreakdown {
  H: RiskScoreFactor
  C_event: RiskScoreFactor
  T: RiskScoreFactor
  E: RiskScoreFactor
  rawScore: number
  score: number
}
export interface Evidence { headline: string; source: string; date: string; channel: Channel }
export interface RiskEvent {
  impact?: MirofishEvidenceItem['impact']
  transportModes?: Mode[]
  suggestions?: string[]
  manualAvoidance?: string[]
  entityIds?: string[]
  evidenceIndex?: number
  mapped?: boolean
  direction?: MirofishEvidenceItem['impact']['direction']
  id: string; title: Localized; shortLabel?: Localized; summary: Localized; score: number; scoreBreakdown?: RiskScoreBreakdown; channel: Channel; date: string; region?: string
  anchors: string[]; primaryAnchor?: string; avoidance: string[]; coordinates: Coordinates; evidence: Evidence[]; lanes: LaneImpact[]
}
export interface RiskFeedWindow { start: string; end: string }
export type RiskFeedSourceMode = 'snapshot' | 'live'
export interface RiskFeedSnapshot {
  events: RiskEvent[]
  sources: NewsSource[]
  watchlist: WatchlistKeyword[]
  window: RiskFeedWindow
  sourceMode: RiskFeedSourceMode
}
export interface NewsSource { name: string; url: string; category: SourceCategory; enabled: boolean }
export interface WatchlistKeyword { id: string; label: Localized; enabled: boolean; anchor?: string; eventIds: string[]; count: number }
export type EntityType = StudioEntityType
export type RelationType = MirofishEdgeType
export interface OntologyNode {
  id: string
  type: EntityType
  rawType?: MirofishNodeType
  name: Localized
  country: Localized
  capability: Localized
  constraint: Localized
  summary?: string
  props?: Record<string, unknown>
  isAgentEligible?: boolean
  anchors: string[]
  position?: Coordinates
  inventoryAnchor?: string
}
export interface OntologyEdge {
  id?: string
  source: string
  target: string
  type: RelationType
  fact?: string
  props?: Record<string, unknown>
  lanes: string[]
}
export interface OntologyGraph {
  nodes: OntologyNode[]
  edges: OntologyEdge[]
  meta?: MirofishMeta
  graphFingerprint?: string
  evidencePackage?: MirofishEvidencePackage
  fictionalDisclaimer?: string
}
export type AgentStance = MirofishStance
export interface ResolvedEvidenceRef {
  index: number
  ref: string
  item: MirofishEvidenceItem
}
export interface AgentPersona {
  id: string
  entityId: string
  role: Localized
  organization: Localized
  stance: AgentStance
  historicalBasis: Localized
  strategicRedLines: Localized[]
  constraints: Localized[]
  actionSpace: Localized[]
  enabled: boolean
  agentId?: number
  entityKey?: string
  entityUuid?: string
  rawEntityType?: MirofishAgentEntityType
  snapshotId?: string
  promptVersion?: string
  userName?: string
  mbti?: MirofishMbti
  profession?: string
  bio?: string
  personaText?: string
  interestedTopics?: string[]
  evidenceRefs?: string[]
  resolvedEvidence?: ResolvedEvidenceRef[]
  scenarioOverlay?: MirofishScenarioOverlay
  quality?: MirofishQuality
  cacheHit?: boolean
  source?: string
  originSource?: string
}
export type SimulationTrack = 'baseline' | 'proactive' | 'compound'
export type Likelihood = 'high' | 'medium' | 'low'
export type CostPressure = Likelihood | 'extreme'
export type InventoryLevel = 'healthy' | 'warning' | 'redline'
export type NetworkExposure = 'direct' | 'downstream' | 'clear'
export interface AgentDecision {
  personaId: string
  role: Localized
  action: Localized
  redLine: Localized
  constraint: Localized
}
export interface WarehouseImpact {
  inventoryEstimate?: {
    coverageDays: number
    safetyDays: number
    weeklyDemand?: number
    unit: string
    delay?: [number, number]
  }
  entityId: string
  inventoryAnchor?: string
  warehouse: Localized
  level: InventoryLevel
  reason: Localized
}
export interface SimulationBranch {
  id: string
  track: SimulationTrack
  likelihood: Likelihood
  delayDays: [number, number]
  delayBasis: Localized
  costPressure: CostPressure
  warehouses: WarehouseImpact[]
  summary: Localized
  assessment?: Localized
  decisions: AgentDecision[]
  negotiation?: { conflict: Localized; resolution: Localized }
}
export type OasisActionType = 'post' | 'reply' | 'endorse' | 'veto'
export type AgentToolId = 'route_compare' | 'node_resilience'
export interface AgentToolCallMetric {
  label: Localized
  value: string
  tone?: 'good' | 'high' | 'critical' | 'plain'
}
export interface AgentToolCall {
  id: string
  tool: AgentToolId
  toolName: Localized
  summary: Localized
  input:
    | { kind: 'route_compare'; laneId: string; avoid: string[]; modes: Mode[] }
    | { kind: 'node_resilience'; strategyIds: string[] }
  metrics: AgentToolCallMetric[]
  conclusion: Localized
  status: 'computed' | 'live' | 'fallback'
}
export interface OasisPost {
  id: string
  round: number
  window: string
  timestamp: string
  authorId: string
  authorName: Localized
  userName: string
  entityType: EntityType
  mbti?: MirofishMbti
  stance: AgentStance
  actionType: OasisActionType
  replyToPostId?: string
  replyToUserName?: string
  content: Localized
  evidenceTags: string[]
  hashtags: string[]
  sentiment: number
  likes: number
  reposts: number
  toolCalls?: AgentToolCall[]
}
export interface OasisRoundMetric {
  round: number
  window: string
  title: Localized
  stanceCounts: Record<AgentStance, number>
  avgSentiment: number
  postCount: number
  headline: Localized
}
export interface OasisSimulationTrace {
  simulationId: string
  snapshotId: string
  posts: OasisPost[]
  roundMetrics: OasisRoundMetric[]
  consensus: Localized
}
export interface SimulationRound { round: number; window: string; title: Localized; branches: SimulationBranch[] }
export interface ImpactReportDocument {
  filename: string
  content: string
}
export interface SimulationResult { sessionId: string; rounds: SimulationRound[]; oasis?: OasisSimulationTrace }
export interface WarehouseBaseline { id: string; anchor: string; dos: number; safetyStock: number; dailyOutbound: number; exposure?: number }
export interface NodeStrategy { id: string; anchor: string; title: Localized; description: Localized; coverage: Record<string, number>; resilience: number; delay: number; quarterlyCost: number; investment: number }
export type CopilotAction =
  | { type: 'events'; ids: string[] }
  | { type: 'stage'; stage: Stage }
  | { type: 'playground'; view?: 'routes' | 'nodes' }
  | { type: 'run' }
  | { type: 'route'; query: RouteQuery; option: string }
  | { type: 'node'; id: string }
export interface CopilotMessage { id: string; role: 'user' | 'assistant'; text: string; trace?: string; entities?: string[]; actions?: { id: string; label: string; action: CopilotAction }[] }
export interface AppState {
  stage: Stage; language: Language; theme: Theme; copilotOpen: boolean
  events: RiskEvent[]; feedWindow: RiskFeedWindow; feedSourceMode: RiskFeedSourceMode
  selectedEventIds: string[]; ontology: OntologyGraph | null; personas: AgentPersona[]; sources: NewsSource[]; watchlist: WatchlistKeyword[]
  simulation: SimulationResult | null; impactReport: ImpactReportDocument | null; branchId: string; runProgress: number | null; personasDirty: boolean
  scenarioBrief: string | null; scenarioBriefDirty: boolean
  simulationStatus: 'loading' | 'ready' | 'error'; simulationError: string | null
  lanes: ReferenceLane[]
  avoidanceOverrides?: string[]
  meaPlans?: { name: string; ids: string[] }[]
  meaHubs?: string[]
  decisionView: 'routes' | 'nodes'; laneId: string; avoidedAnchors: string[]; adoptedRoutes: Record<string, AdoptedRoute>; strategies: string[]
  routeSelection: Partial<Pick<RouteQuery, 'from' | 'to'>> & Pick<RouteQuery, 'modes' | 'via' | 'segmentModes'>
  messages: CopilotMessage[]
}

export interface AdoptedRoute { query: RouteQuery; option: CompareRoute; overrides: RouteParamOverrides }
