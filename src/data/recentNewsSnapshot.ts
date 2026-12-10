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
    title: pair('亚欧航线分阶段重返苏伊士引发欧洲与红海港口集聚拥堵', 'Phased Suez returns trigger double-arrival port bunching'),
    shortLabel: pair('苏伊士与红海', 'Suez & Red Sea'),
    summary: pair(
      '马士基与赫伯罗特 Gemini 联盟分阶段恢复苏伊士航线，叠加好望角绕航船只同步抵港，造成鹿特丹、英国港口及吉达码头船期集聚与堆场拥堵。',
      'Phased Suez Canal returns by Maersk and Hapag-Lloyd Gemini loops overlap with Cape-routed arrivals, causing vessel bunching and yard congestion at Rotterdam, UK ports, and Jeddah.'
    ),
    score: 86,
    channel: 'maritime',
    date: '2026-12-06T16:10:00Z',
    region: 'middle-east',
    anchors: ['chokepoint:suez-canal', 'chokepoint:bab-el-mandeb', 'port:NLRTM', 'port:SAJED'],
    avoidance: ['chokepoint:suez-canal', 'chokepoint:bab-el-mandeb'],
    modes: ['sea'],
    evidence: [
      { source: "Lloyd's List", headline: 'Bab-el-Mandeb and Suez transits hit post-2023 highs as carriers phase back Asia–Europe loops', channel: 'maritime', date: '2026-12-06T16:10:00Z' },
      { source: 'The Loadstar', headline: 'Double-arrival vessel bunching strains Rotterdam, UK terminals, and Jeddah yards', channel: 'maritime', date: '2026-12-05T11:45:00Z' },
    ],
  },
  {
    id: 'EVT-202612-03',
    title: pair('德路里世界集装箱运价指数反弹 7%，亚欧即期运价大涨', 'Drewry WCI rebounds 7% as Asia–Europe spot rates surge'),
    shortLabel: pair('鹿特丹 / 亚欧运价', 'Rotterdam / WCI'),
    summary: pair(
      '12 月 1 日 FAK 调价及 1,000–1,500 美元/FEU 旺季附加费落地，推动德路里 WCI 周涨 7% 至 4,308 美元；上海—鹿特丹涨 15% 至 3,994 美元，上海—热那亚涨 16%。',
      'Dec 1 FAK hikes and $1,000–$1,500/FEU peak season surcharges lifted Drewry WCI 7% to $4,308/FEU; Shanghai–Rotterdam jumped 15% to $3,994 and Shanghai–Genoa rose 16% to $5,577.'
    ),
    score: 82,
    channel: 'market',
    date: '2026-12-04T15:00:00Z',
    region: 'europe',
    anchors: ['port:NLRTM', 'sea:red-sea', 'chokepoint:suez-canal'],
    avoidance: [],
    modes: ['sea'],
    evidence: [
      { source: 'Drewry', headline: 'World Container Index rises 7% to $4,308/FEU on Asia–Europe rate surge (week of Dec 3)', channel: 'market', date: '2026-12-04T15:00:00Z' },
      { source: 'The Loadstar', headline: 'December 1 FAK and PSS hikes push Shanghai–Rotterdam spot rates up 15%', channel: 'market', date: '2026-12-03T10:15:00Z' },
    ],
  },
  {
    id: 'EVT-202612-04',
    title: pair('华南南沙/宁波与南非德班港持续拥堵及冬季海况延误', 'Heavy berth congestion at Nansha, Ningbo and Durban amid winter sea conditions'),
    shortLabel: pair('南沙 / 德班港', 'Nansha / Durban'),
    summary: pair(
      '德班港因设备故障与恶劣天气平均等泊约 8 天；华南南沙与宁波港维持高堆场密度与泊位紧张，青岛附近大风浪间歇限制引航。',
      'Durban Pier 2 faces ~8-day vessel waits from crane breakdowns and weather; Nansha and Ningbo report heavy berth and yard density while rough seas periodically restrict Qingdao pilotage.'
    ),
    score: 78,
    channel: 'weather',
    date: '2026-12-05T08:40:00Z',
    region: 'east-asia',
    anchors: ['port:CNNSA', 'port:ZADUR', 'chokepoint:cape-of-good-hope'],
    avoidance: [],
    modes: ['sea'],
    evidence: [
      { source: 'Kuehne+Nagel', headline: 'Durban 7-day vessel wait lingers near 8 days alongside heavy Nansha and Ningbo yard density', channel: 'weather', date: '2026-12-05T08:40:00Z' },
      { source: 'Container News', headline: 'Adverse winter sea conditions and terminal bottlenecks squeeze global schedule reliability', channel: 'weather', date: '2026-12-04T06:30:00Z' },
    ],
  },
  {
    id: 'EVT-202612-05',
    title: pair('冬季电商与 AI 硬件出货推升全球航空货运运价至 $4.47/kg', 'Winter e-commerce and AI hardware demand lifts global airfreight to $4.47/kg'),
    shortLabel: pair('中东/欧亚空运', 'Eurasia Air Cargo'),
    summary: pair(
      '受年末电商与 AI 硬件强劲需求及航线调整影响，德路里航空货运价格指数上涨约 8% 至 4.47 美元/公斤，欧亚及主干全货机舱位偏紧。',
      'Strong winter e-commerce and AI hardware flows pushed the Drewry Airfreight Price Index up ~8% to $4.47/kg, tightening eastbound and northbound freighter capacity.'
    ),
    score: 75,
    channel: 'market',
    date: '2026-12-03T12:20:00Z',
    region: 'middle-east',
    anchors: ['airspace:middle-east', 'airport:DXB', 'airport:AMS', 'airport:LHR'],
    avoidance: ['airspace:middle-east'],
    modes: ['air'],
    evidence: [
      { source: 'Drewry', headline: 'Airfreight Price Index climbs ~8% to $4.47/kg entering winter peak', channel: 'market', date: '2026-12-03T12:20:00Z' },
      { source: 'Container News', headline: 'Air cargo spot rates stay elevated amid peak demand and routing adjustments', channel: 'market', date: '2026-12-02T14:00:00Z' },
    ],
  },
  {
    id: 'EVT-202612-06',
    title: pair('UNCTAD 警示多咽喉叠加冲击海运增长，欧美港口劳工与政策风险持续', 'UNCTAD warns chokepoint disruptions stall maritime growth amid port labor risks'),
    shortLabel: pair('英国/欧洲政策与劳工', 'Europe / Global Policy'),
    summary: pair(
      '联合国贸发会议警示霍尔木兹、红海与黑海多咽喉受阻令全球海运贸易增长趋近停滞；叠加欧洲部分港口罢工日及美西码头劳资谈判反复延期，全球船期准点率不足 50%。',
      'UNCTAD warns cumulative Hormuz, Red Sea, and Black Sea disruptions stall seaborne trade growth, while European strike days and rolling U.S. West Coast labor extensions keep schedule reliability below 50%.'
    ),
    score: 72,
    channel: 'policy',
    date: '2026-12-02T11:00:00Z',
    region: 'europe',
    anchors: ['port:GBFXT', 'chokepoint:suez-canal', 'chokepoint:strait-of-hormuz', 'port:NLRTM'],
    avoidance: [],
    modes: ['sea'],
    evidence: [
      { source: 'FreightWaves', headline: 'UNCTAD warns chokepoint disruptions flatline global maritime trade growth', channel: 'policy', date: '2026-12-02T11:00:00Z' },
      { source: 'FreightWaves', headline: 'Rolling PMA–ILWU Local 26 extensions and European strike days keep port operators on edge', channel: 'policy', date: '2026-12-01T17:30:00Z' },
    ],
  },
]

export const buildRecentNewsEvents = (lanes: ReferenceLane[]): RiskEvent[] => eventSeeds.map(({ modes, ...seed }) => {
  const primary = anchors[seed.anchors[0]]
  return {
    ...seed,
    coordinates: primary?.lon != null && primary.lat != null ? [primary.lon, primary.lat] : [0, 0],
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
  { id: 'suez', label: pair('苏伊士运河', 'Suez Canal'), anchor: 'chokepoint:suez-canal', terms: ['suez', '苏伊士'] },
  { id: 'redsea', label: pair('红海与曼德海峡', 'Red Sea & Bab-el-Mandeb'), anchor: 'sea:red-sea', terms: ['red sea', 'bab-el-mandeb', '红海'] },
  { id: 'rotterdam', label: pair('鹿特丹港', 'Rotterdam'), anchor: 'port:NLRTM', terms: ['rotterdam', '鹿特丹'] },
  { id: 'nansha', label: pair('南沙 / 宁波港', 'Nansha & Ningbo'), anchor: 'port:CNNSA', terms: ['nansha', 'ningbo', '南沙', '宁波'] },
  { id: 'durban', label: pair('德班港', 'Durban'), anchor: 'port:ZADUR', terms: ['durban', '德班'] },
  { id: 'airfreight', label: pair('航空货运', 'Air Cargo'), anchor: 'airspace:middle-east', terms: ['airfreight', 'air cargo', '航空货运'] },
  { id: 'wci', label: pair('运价指数 (WCI)', 'Freight Rates (WCI)'), terms: ['wci', 'fak', 'spot rates', '运价'] },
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
