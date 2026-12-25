import bundle from '../generated/referenceBundle.json'
import defaultNewsSources from '../../data/config/newsSources.json'
import recentNews from '../../data/demo/recent-news.json'
import { computeRiskScore } from './riskScoring'
import type {
  Anchor,
  Exposure,
  LaneImpact,
  Mode,
  NewsSource,
  ReferenceLane,
  RiskEvent,
  RiskFeedWindow,
  RiskScoreBreakdown,
  RiskScoreFactorKey,
  WatchlistKeyword,
} from '../types'

const anchors: Record<string, Anchor> = bundle.anchors
const exposureRank: Record<Exposure, number> = { must: 4, main: 3, shared: 2, alt_only: 1 }

export function computeAnchorImpacts(lanes: ReferenceLane[], targets: string[], modes?: Mode[]): LaneImpact[] {
  return lanes
    .flatMap(lane =>
      (Object.entries(lane.modes) as [Mode, NonNullable<ReferenceLane['modes'][Mode]>][]).flatMap(([mode, data]) => {
        if (modes && !modes.includes(mode)) return []
        const best = targets
          .map(id => data.anchor_exposure[id])
          .filter((exposure): exposure is Exposure => Boolean(exposure))
          .sort((a, b) => exposureRank[b] - exposureRank[a])[0]
        return best ? [{ id: lane.id, mode, exposure: best }] : []
      }),
    )
    .sort((a, b) => exposureRank[b.exposure] - exposureRank[a.exposure])
}

export const snapshotWindow: RiskFeedWindow = recentNews.window

interface SnapshotEventSeed {
  id: string
  title: RiskEvent['title']
  shortLabel: NonNullable<RiskEvent['shortLabel']>
  summary: RiskEvent['summary']
  score: number
  scoreFactors?: Pick<RiskScoreBreakdown, RiskScoreFactorKey>
  channel: RiskEvent['channel']
  date: string
  region: string
  anchors: string[]
  avoidance: string[]
  modes: Mode[]
  evidence: RiskEvent['evidence']
}

const eventSeeds = recentNews.events as unknown as SnapshotEventSeed[]
const extraSources = recentNews.extraSources as unknown as NewsSource[]
const watchlistTemplates = recentNews.watchlistTemplates as unknown as {
  id: string
  label: WatchlistKeyword['label']
  anchor?: string
  terms: string[]
}[]

export const buildRecentNewsEvents = (lanes: ReferenceLane[]): RiskEvent[] =>
  eventSeeds.map(({ modes, scoreFactors, ...seed }) => {
    const primary = anchors[seed.anchors[0]]
    const scoreBreakdown = scoreFactors ? computeRiskScore(scoreFactors) : undefined
    return {
      ...seed,
      score: scoreBreakdown?.score ?? seed.score,
      ...(scoreBreakdown ? { scoreBreakdown } : {}),
      coordinates: primary?.lon != null && primary.lat != null ? [primary.lon, primary.lat] : [45, 22],
      lanes: computeAnchorImpacts(lanes, seed.anchors, modes),
    }
  })

const seenSources = new Set<string>()
export const snapshotNewsSources: NewsSource[] = [
  ...defaultNewsSources.map(source => ({ ...source, category: source.category as NewsSource['category'], enabled: true })),
  ...extraSources,
].filter(source => {
  const key = source.name.toLowerCase()
  if (seenSources.has(key)) return false
  seenSources.add(key)
  return true
})

export function buildWatchlistFromEvents(events: RiskEvent[]): WatchlistKeyword[] {
  return watchlistTemplates.map(template => {
    const matched = events.filter(event => {
      if (template.anchor && event.anchors.includes(template.anchor)) return true
      const haystack = [
        event.title.zh,
        event.title.en,
        event.summary.zh,
        event.summary.en,
        ...event.evidence.map(e => e.headline),
      ]
        .join(' ')
        .toLowerCase()
      return template.terms.some(term => haystack.includes(term.toLowerCase()))
    })
    const eventIds = matched.map(event => event.id)
    return {
      id: template.id,
      label: template.label,
      anchor: template.anchor,
      enabled: true,
      eventIds,
      count: eventIds.length,
    }
  })
}
