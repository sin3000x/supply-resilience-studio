import type { CompareRoute, RouteQuery } from './map/types'

export type Language = 'zh' | 'en'
export type Localized = Record<Language, string>
export type Theme = 'light' | 'dark' | 'system'
export type Stage = 1 | 2 | 3
export type Mode = 'sea' | 'air' | 'rail' | 'road' | 'sea-land' | 'sea-air'
export type Exposure = 'must' | 'main' | 'shared' | 'alt_only'
export type Channel = 'maritime' | 'policy' | 'weather' | 'market'
export type SourceCategory = 'world' | 'regional' | 'trade' | 'shipping' | 'official' | 'weather' | 'market'
export type Coordinates = [number, number]

export interface Anchor { id: string; kind: string; name: Localized; lon: number | null; lat: number | null; region: string | null; codes: Record<string, unknown> }
export interface ReferencePath { id: string; role: string; anchors: string[] }
export interface ReferenceLane {
  id: string
  origin: string
  destination: string
  basis: string
  modes: Partial<Record<Mode, { confidence: string; anchor_exposure: Partial<Record<string, Exposure>>; paths: ReferencePath[] }>>
}
export interface LaneImpact { id: string; mode: Mode; exposure: Exposure; verified: boolean }
export interface Evidence { headline: string; source: string; date: string; channel: Channel }
export interface RiskEvent {
  id: string; title: Localized; shortLabel?: Localized; summary: Localized; score: number; channel: Channel; date: string; region?: string
  anchors: string[]; avoidance: string[]; coordinates: Coordinates; evidence: Evidence[]; lanes: LaneImpact[]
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
export interface OntologyNode { id: string; anchor: string; layer: 0 | 1 | 2 | 3; dos?: number; safetyStock?: number; dailyOutbound?: number; exposure: number }
export interface OntologyEdge { source: string; target: string; lanes: string[] }
export interface AgentPersona { id: string; role: Localized; mandate: Localized; riskAppetite: number; priority: number; enabled: boolean }
export interface PartyPayoff { personaId: string; action: Localized; payoff: number }
export interface SimulationBranch {
  id: string; track: number; probability: number; delay: number; cost: number; dos: Record<string, number>
  summary: Localized; payoffs: PartyPayoff[]
}
export interface SimulationRound { round: number; window: string; title: Localized; branches: SimulationBranch[] }
export interface NodeStrategy { id: string; anchor: string; title: Localized; description: Localized; coverage: Record<string, number>; resilience: number; delay: number; quarterlyCost: number; investment: number }
export type CopilotAction =
  | { type: 'events'; ids: string[] }
  | { type: 'stage'; stage: Stage }
  | { type: 'run' }
  | { type: 'route'; query: RouteQuery; option: string }
  | { type: 'node'; id: string }
export interface CopilotMessage { id: string; role: 'user' | 'assistant'; text: string; trace?: string; entities?: string[]; actions?: { id: string; label: string; action: CopilotAction }[] }
export interface AppState {
  stage: Stage; language: Language; theme: Theme; copilotOpen: boolean
  events: RiskEvent[]; feedWindow: RiskFeedWindow; feedSourceMode: RiskFeedSourceMode
  selectedEventIds: string[]; personas: AgentPersona[]; sources: NewsSource[]; watchlist: WatchlistKeyword[]
  simulation: SimulationRound[]; branchId: string; runProgress: number | null; personasDirty: boolean
  decisionView: 'routes' | 'nodes'; laneId: string; avoidedAnchors: string[]; adoptedRoutes: Record<string, AdoptedRoute>; strategies: string[]
  routeSelection: Partial<Pick<RouteQuery, 'from' | 'to'>> & Pick<RouteQuery, 'modes' | 'via'>
  messages: CopilotMessage[]
}

export interface AdoptedRoute { query: RouteQuery; option: CompareRoute }
