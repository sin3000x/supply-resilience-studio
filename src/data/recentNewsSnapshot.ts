import bundle from './generated/referenceBundle.json'
import defaultNewsSources from '../../data/config/newsSources.json'
import { pair } from '../i18n'
import type { Anchor, Exposure, LaneImpact, Mode, NewsSource, ReferenceLane, RiskEvent, RiskFeedWindow, WatchlistKeyword } from '../types'

const anchors: Record<string, Anchor> = bundle.anchors
const exposureRank: Record<Exposure, number> = { must: 4, main: 3, shared: 2, alt_only: 1 }

export function computeAnchorImpacts(lanes: ReferenceLane[], targets: string[], modes?: Mode[]): LaneImpact[] {
  return lanes.flatMap(lane => (Object.entries(lane.modes) as [Mode, NonNullable<ReferenceLane['modes'][Mode]>][]).flatMap(([mode, data]) => {
    if (modes && !modes.includes(mode)) return []
    const best = targets
      .map(id => data.anchor_exposure[id])
      .filter((exposure): exposure is Exposure => Boolean(exposure))
      .sort((a, b) => exposureRank[b] - exposureRank[a])[0]
    return best ? [{ id: lane.id, mode, exposure: best, verified: lane.basis === 'verified' }] : []
  })).sort((a, b) => Number(b.verified) - Number(a.verified) || exposureRank[b.exposure] - exposureRank[a.exposure])
}

export const snapshotWindow: RiskFeedWindow = {
  start: '2026-12-01',
  end: '2026-12-08',
}

interface SnapshotEventSeed {
  id: string
  title: RiskEvent['title']
  shortLabel: NonNullable<RiskEvent['shortLabel']>
  summary: RiskEvent['summary']
  score: number
  channel: RiskEvent['channel']
  date: string
  region: string
  anchors: string[]
  avoidance: string[]
  modes: Mode[]
  evidence: RiskEvent['evidence']
}

const eventSeeds: SnapshotEventSeed[] = [
  {
    id: 'EVT-202612-01',
    title: pair('霍尔木兹海峡商船遇袭与水雷威胁升级', 'Strait of Hormuz vessel strikes and naval mine escalation'),
    shortLabel: pair('霍尔木兹海峡', 'Strait of Hormuz'),
    summary: pair(
      '阿曼海萨布附近外航 LNG 船遭不明投射物击中起火，多艘油轮触发水雷风险，霍尔木兹海峡商船通行受阻并导致阿联酋东岸陆运拥堵。',
      'An outbound LNG carrier caught fire after a projectile strike near Khasab, Oman alongside tanker mine incidents, restricting Hormuz commercial transits and congesting UAE east-coast overland routes.'
    ),
    score: 93,
    channel: 'maritime',
    date: '2026-12-07T09:30:00Z',
    region: 'middle-east',
    anchors: ['chokepoint:strait-of-hormuz', 'port:AEJEA', 'port:AEFJR', 'port:SADMM'],
    avoidance: ['chokepoint:strait-of-hormuz'],
    modes: ['sea'],
    evidence: [
      { source: 'Maritime Executive', headline: 'Outbound LNG carrier struck near Khasab as Strait of Hormuz security crisis escalates', channel: 'maritime', date: '2026-12-07T09:30:00Z' },
      { source: 'UKMTO', headline: 'Naval mine incidents and transit restrictions choke commercial shipping in Strait of Hormuz', channel: 'maritime', date: '2026-12-06T14:20:00Z' },
    ],
  },
  {
    id: 'EVT-202612-02',
    title: pair('红海与曼德海峡通行波动引发吉达及苏伊士口岸船期集聚', 'Red Sea and Bab-el-Mandeb transit swings trigger Jeddah & Suez port bunching'),
    shortLabel: pair('红海与苏伊士', 'Red Sea & Suez'),
    summary: pair(
      '船司分阶段恢复红海及曼德海峡通行，叠加好望角绕航船只同步抵港，导致吉达伊斯兰港、塞得港及东非转运支线出现集中靠泊与堆场拥堵。',
      'Phased returns through Bab-el-Mandeb and the Suez Canal overlap with Cape-routed arrivals, causing vessel bunching and yard congestion at Jeddah Islamic Port, Port Said, and East Africa feeders.'
    ),
    score: 86,
    channel: 'maritime',
    date: '2026-12-06T16:10:00Z',
    region: 'middle-east',
    anchors: ['chokepoint:bab-el-mandeb', 'chokepoint:suez-canal', 'port:SAJED', 'port:EGPSD'],
    avoidance: ['chokepoint:bab-el-mandeb', 'chokepoint:suez-canal'],
    modes: ['sea'],
    evidence: [
      { source: "Lloyd's List", headline: 'Bab-el-Mandeb and Suez transits fluctuate sharply as carriers adjust Middle East–Red Sea loops', channel: 'maritime', date: '2026-12-06T16:10:00Z' },
      { source: 'The Loadstar', headline: 'Double-arrival vessel bunching strains Jeddah terminals and Suez Canal anchorage yards', channel: 'maritime', date: '2026-12-05T11:45:00Z' },
    ],
  },
  {
    id: 'EVT-202612-03',
    title: pair('南非德班港持续拥堵与好望角冬季海况延误', 'Heavy berth congestion at Durban Port amid rough Cape of Good Hope sea conditions'),
    shortLabel: pair('德班港与好望角', 'Durban & Cape'),
    summary: pair(
      '南非德班港二号码头受起重设备故障及大风浪天气影响，平均等泊时间维持在 8 天左右，好望角外航船期顺延并波及约翰内斯堡陆运补货。',
      'Durban Pier 2 faces ~8-day vessel waits from crane breakdowns and rough weather, delaying Cape-routed sailings and inland replenishment into Johannesburg.'
    ),
    score: 81,
    channel: 'weather',
    date: '2026-12-05T08:40:00Z',
    region: 'southern-africa',
    anchors: ['port:ZADUR', 'chokepoint:cape-of-good-hope', 'city:ZAJNB'],
    avoidance: [],
    modes: ['sea'],
    evidence: [
      { source: 'Kuehne+Nagel', headline: 'Durban 7-day vessel wait lingers near 8 days amid equipment downtime and swells', channel: 'weather', date: '2026-12-05T08:40:00Z' },
      { source: 'Container News', headline: 'Rough Cape of Good Hope sea conditions squeeze Southern Africa schedule reliability', channel: 'weather', date: '2026-12-04T06:30:00Z' },
    ],
  },
  {
    id: 'EVT-202612-04',
    title: pair('中东 FIR 空域流控收紧，中东非全货机舱位与运价同步走高', 'Middle East FIR airspace restrictions lift MEA freighter rates and tighten capacity'),
    shortLabel: pair('中东空域与空运', 'ME FIR & Air Cargo'),
    summary: pair(
      '受中东多段 FIR 航路绕飞限制及年末电商、ICT 备货需求叠加影响，迪拜、利雅得及开罗方向全货机舱位偏紧，即期空运运价上浮约 8%。',
      'Middle East FIR overflight detours combined with year-end peak demand tightened freighter slots into Dubai, Riyadh, and Cairo, lifting MEA spot airfreight rates by ~8%.'
    ),
    score: 77,
    channel: 'market',
    date: '2026-12-04T12:20:00Z',
    region: 'middle-east',
    anchors: ['airspace:middle-east', 'airport:DXB', 'airport:RUH', 'airport:CAI'],
    avoidance: ['airspace:middle-east'],
    modes: ['air'],
    evidence: [
      { source: 'Drewry', headline: 'Middle East & Africa airfreight spot rates climb ~8% amid FIR rerouting and peak demand', channel: 'market', date: '2026-12-04T12:20:00Z' },
      { source: 'Container News', headline: 'Dubai and Riyadh maindeck cargo slots tighten as carriers extend airspace detours', channel: 'market', date: '2026-12-03T14:00:00Z' },
    ],
  },
  {
    id: 'EVT-202612-05',
    title: pair('中东及东非航线战争险与旺季附加费上调，海湾跨境陆运时窗趋紧', 'War-risk & peak surcharges rise on Gulf and East Africa trades as overland slots tighten'),
    shortLabel: pair('海湾与东非附加费', 'Gulf & East Africa'),
    summary: pair(
      '船司对海湾及红海—东非航段加征 1,000–1,500 美元/FEU 旺季与风险附加费；塞拉莱、富查伊拉湾外改靠货量激增，阿曼—沙特及东非口岸通关预约排队拉长。',
      'Carriers introduced $1,000–$1,500/FEU peak and war-risk surcharges across Gulf and Red Sea–East Africa lanes, while outside-Gulf diversions at Salalah and Fujairah lengthen border queues.'
    ),
    score: 74,
    channel: 'policy',
    date: '2026-12-02T11:00:00Z',
    region: 'africa',
    anchors: ['sea:red-sea', 'port:OMSLL', 'port:AEFJR', 'city:ETADD'],
    avoidance: [],
    modes: ['sea'],
    evidence: [
      { source: 'FreightWaves', headline: 'War-risk and peak surcharges push Gulf and East Africa container landed costs higher', channel: 'policy', date: '2026-12-02T11:00:00Z' },
      { source: 'Suez Canal Authority', headline: 'Red Sea and Gulf of Aden transit advisories keep regional feeder schedules volatile', channel: 'policy', date: '2026-12-01T17:30:00Z' },
    ],
  },
]

export const buildRecentNewsEvents = (lanes: ReferenceLane[]): RiskEvent[] => eventSeeds.map(({ modes, ...seed }) => {
  const primary = anchors[seed.anchors[0]]
  return {
    ...seed,
    coordinates: primary?.lon != null && primary.lat != null ? [primary.lon, primary.lat] : [45, 22],
    lanes: computeAnchorImpacts(lanes, seed.anchors, modes),
  }
})

const extraSources: NewsSource[] = [
  { name: 'Maritime Executive', url: 'https://maritime-executive.com/', category: 'shipping', enabled: true },
  { name: 'UKMTO', url: 'https://www.ukmto.org/', category: 'official', enabled: true },
  { name: "Lloyd's List", url: 'https://www.lloydslist.com/', category: 'shipping', enabled: true },
  { name: 'The Loadstar', url: 'https://theloadstar.com/', category: 'shipping', enabled: true },
  { name: 'Drewry', url: 'https://www.drewry.co.uk/', category: 'market', enabled: true },
  { name: 'Kuehne+Nagel', url: 'https://www.kuehne-nagel.com/', category: 'shipping', enabled: true },
  { name: 'Container News', url: 'https://container-news.com/', category: 'shipping', enabled: true },
  { name: 'FreightWaves', url: 'https://www.freightwaves.com/', category: 'trade', enabled: true },
  { name: 'WMO', url: 'https://wmo.int/', category: 'weather', enabled: true },
  { name: 'Suez Canal Authority', url: 'https://www.suezcanal.gov.eg/', category: 'official', enabled: true },
]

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

const watchlistTemplates: { id: string; label: WatchlistKeyword['label']; anchor?: string; terms: string[] }[] = [
  { id: 'hormuz', label: pair('霍尔木兹海峡', 'Strait of Hormuz'), anchor: 'chokepoint:strait-of-hormuz', terms: ['hormuz', '霍尔木兹'] },
  { id: 'redsea', label: pair('红海与曼德海峡', 'Red Sea & Bab-el-Mandeb'), anchor: 'chokepoint:bab-el-mandeb', terms: ['red sea', 'bab-el-mandeb', '红海', '曼德'] },
  { id: 'suez', label: pair('苏伊士运河', 'Suez Canal'), anchor: 'chokepoint:suez-canal', terms: ['suez', '苏伊士'] },
  { id: 'jebel', label: pair('杰贝阿里 / 迪拜', 'Jebel Ali & Dubai'), anchor: 'port:AEJEA', terms: ['jebel', 'dubai', '杰贝阿里', '迪拜'] },
  { id: 'jeddah', label: pair('吉达 / 利雅得', 'Jeddah & Riyadh'), anchor: 'port:SAJED', terms: ['jeddah', 'riyadh', '吉达', '利雅得'] },
  { id: 'durban', label: pair('德班港 / 好望角', 'Durban & Cape'), anchor: 'port:ZADUR', terms: ['durban', 'cape', '德班', '好望角'] },
  { id: 'airfreight', label: pair('中东空域与空运', 'ME FIR & Air Cargo'), anchor: 'airspace:middle-east', terms: ['fir', 'airfreight', '空域', '全货机'] },
  { id: 'eastafrica', label: pair('东非与塞拉莱', 'East Africa & Salalah'), anchor: 'port:OMSLL', terms: ['salalah', 'east africa', '塞拉莱', '东非'] },
]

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
      ].join(' ').toLowerCase()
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
