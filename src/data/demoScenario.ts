import bundle from './referenceBundle.json'
import { pair } from '../i18n'
import type { AgentPersona, Anchor, Channel, Exposure, LaneImpact, Mode, NewsSource, NodeStrategy, OntologyEdge, OntologyNode, ReferenceLane, RiskEvent, RouteOption, SimulationRound, WatchlistKeyword } from '../types'

export const anchors: Record<string, Anchor> = bundle.anchors
export const lanes = bundle.lanes as ReferenceLane[]
export const laneById = Object.fromEntries(lanes.map(lane => [lane.id, lane]))
export const sites = Object.fromEntries(bundle.sites.map(site => [site.id, site.anchor]))
export const reference = bundle.meta
export const avoidanceIds = ['chokepoint:strait-of-hormuz', 'chokepoint:bab-el-mandeb', 'chokepoint:suez-canal', 'airspace:middle-east']
export const [hormuz, mandeb, suez, fir] = avoidanceIds
export const channels: Channel[] = ['maritime', 'policy', 'weather', 'market']
export const exposureRank: Record<Exposure, number> = {must: 4, main: 3, shared: 2, alt_only: 1}
const date = (day: number, time: string) => `2026-12-${String(day).padStart(2, '0')}T${time}:00Z`
export const eventDay = (stamp: string) => Number(stamp.slice(8, 10))
export const stampLabel = (stamp: string) => stamp.slice(5, 16).replace('T', ' ') + ' UTC'
export const severity = (score: number) => score >= 85 ? 'critical' : score >= 75 ? 'high' : 'guarded'

function impacts(targets: string[], modes?: Mode[]): LaneImpact[] {
  return lanes.flatMap(lane => (Object.entries(lane.modes) as [Mode, NonNullable<ReferenceLane['modes'][Mode]>][]).flatMap(([mode, data]) => {
    if (modes && !modes.includes(mode)) return []
    const best = targets.map(id => data.anchor_exposure[id]).filter((exposure): exposure is Exposure => Boolean(exposure)).sort((a, b) => exposureRank[b] - exposureRank[a])[0]
    return best ? [{id: lane.id, mode, exposure: best, verified: lane.basis === 'verified'}] : []
  })).sort((a, b) => Number(b.verified) - Number(a.verified) || exposureRank[b.exposure] - exposureRank[a.exposure])
}

const eventInputs = [
  { title: pair('霍尔木兹海峡海运风险升级','Hormuz maritime risk escalates'), summary: pair('波斯湾船舶保险审查趋严，货主开始评估富查伊拉与塞拉莱接驳。','Tighter vessel insurance checks in the Gulf prompt shippers to assess Fujairah and Salalah relays.'), score: 92, channel: 'maritime', day: 8, time: '08:20', anchors: [hormuz,'port:AEJEA','port:SADMM'], avoidance: [hormuz], mode: ['sea'], headlines: [['UKMTO','Gulf transit advisory puts Hormuz crossings under heightened review'],['gCaptain','Gulf-bound carriers review east-coast relay capacity']] },
  { title: pair('曼德海峡与红海无人机风险上升','Bab-el-Mandeb and Red Sea drone risk rises'), summary: pair('航司调低红海南段班列频率，部分亚欧货量转向好望角。','Carriers trim southern Red Sea sailings and shift some Asia–Europe volumes around the Cape.'), score: 89, channel: 'maritime', day: 7, time: '14:10', anchors: [mandeb,'sea:red-sea'], avoidance: [mandeb], mode: ['sea'], headlines: [['gCaptain','Southern Red Sea alerts trigger a new wave of carrier diversions'],['Shipping & Freight','Asia–Europe shippers reassess Red Sea transit windows']] },
  { title: pair('中东飞行情报区限制收紧','Middle East FIR restrictions tighten'), summary: pair('区域空域限制压缩全货机可用班次，欧洲方向需重算绕飞时效。','Regional restrictions reduce freighter availability and trigger a review of Europe-bound flight schedules.'), score: 81, channel: 'policy', day: 7, time: '07:40', anchors: [fir], avoidance: [fir], mode: ['air'], headlines: [['Reuters Business','Air cargo operators revise schedules after regional airspace restrictions'],['Al Jazeera','Airspace advisories prompt changes to Gulf transit schedules']] },
  { title: pair('阿拉伯海沙尘与港口作业放缓','Arabian Sea dust slows Gulf port operations'), summary: pair('能见度下降影响杰贝阿里与吉达作业，船舶等泊和公路提货时间延长。','Lower visibility slows operations at Jebel Ali and Jeddah, extending berth waits and truck collection windows.'), score: 76, channel: 'weather', day: 5, time: '11:15', anchors: ['port:AEJEA','port:SAJED'], avoidance: [], mode: ['sea'], headlines: [['WMO','Dust advisory flags reduced visibility near Gulf approaches'],['Port & Logistics','Jebel Ali and Jeddah report slower yard and gate throughput']] },
  { title: pair('战争险附加费与 FBX 运价上行','War-risk surcharges and FBX freight rates rise'), summary: pair('情景中亚洲至北欧即期运价周涨 18%，Polymarket 航线中断合约升至 37%。','In this scenario, Asia–North Europe spot rates rise 18% week over week and Polymarket disruption odds reach 37%.'), score: 74, channel: 'market', day: 4, time: '16:30', anchors: ['sea:red-sea',hormuz,suez], avoidance: [], mode: ['sea'], headlines: [['Freightos Baltic Index','Asia–North Europe spot rates climb as war-risk surcharges widen'],['Polymarket','Red Sea disruption contract reprices as diversions persist']] },
  { title: pair('苏伊士运河北向船队出现瓶颈','Suez northbound convoy bottleneck develops'), summary: pair('北向船队集结时间延长，地中海接驳及欧洲仓补货窗口被压缩。','Longer convoy assembly times compress Mediterranean feeder and European replenishment windows.'), score: 68, channel: 'maritime', day: 2, time: '09:05', anchors: [suez,'port:EGPSD'], avoidance: [suez], mode: ['sea'], headlines: [['Suez Canal Authority','Northbound convoy schedule adjusts amid vessel bunching'],['Trade & Tariffs','Mediterranean connections tighten as northbound waits lengthen']] },
] satisfies {title: RiskEvent['title']; summary: RiskEvent['summary']; score: number; channel: Channel; day: number; time: string; anchors: string[]; avoidance: string[]; mode: Mode[]; headlines: string[][]}[]

export const events: RiskEvent[] = eventInputs.map((input, index) => {
  const { anchors: affected, headlines, day, time, mode, ...event } = input
  const location = anchors[affected[0]]
  return {...event, id: `EVT-ME-0${index + 1}`, anchors: affected, date: date(day, time), coordinates: [location.lon, location.lat], lanes: impacts(affected, mode),
    evidence: headlines.map(([source, headline], entry) => ({source, headline, channel: entry === 1 && index === 2 ? 'policy' : input.channel, date: date(day, entry ? '03:45' : time)}))}
})
export const signals = events.flatMap(event => event.evidence.map(evidence => ({...evidence, eventId: event.id, score: event.score}))).sort((a,b) => b.date.localeCompare(a.date))
export const newsSources: NewsSource[] = [
  ...bundle.newsSources.map(source => ({...source, category: source.category as NewsSource['category'], enabled: true})),
  {name: 'UKMTO', url: 'https://www.ukmto.org/', category: 'official', enabled: true},
  {name: 'WMO', url: 'https://wmo.int/', category: 'weather', enabled: true},
  {name: 'Freightos Baltic Index', url: 'https://www.freightos.com/freight-resources/freightos-baltic-index/', category: 'market', enabled: true},
  {name: 'Polymarket', url: 'https://polymarket.com/', category: 'market', enabled: true},
  {name: 'Suez Canal Authority', url: 'https://www.suezcanal.gov.eg/', category: 'official', enabled: true},
]
const uniqueLanesForEvents = (numbers: number[]) => new Set(numbers.flatMap(number => events[number - 1].lanes.map(lane => lane.id))).size
const keyword = (id: string, label: WatchlistKeyword['label'], eventNumbers: number[], anchor?: string): WatchlistKeyword => ({
  id, label, anchor, enabled: true, eventIds: eventNumbers.map(number => events[number - 1].id),
  count: bundle.watchlist.find(item => item.anchor_id === anchor)?.lane_count ?? (anchor ? uniqueLanesForEvents(eventNumbers) : eventNumbers.length),
})
export const initialWatchlist = [
  keyword('hormuz',pair('霍尔木兹海峡','Strait of Hormuz'),[1],hormuz),
  keyword('mandeb',pair('曼德海峡','Bab-el-Mandeb'),[2],mandeb),
  keyword('redsea',pair('红海','Red Sea'),[2,5],'sea:red-sea'),
  keyword('jebel',pair('杰贝阿里','Jebel Ali'),[1,4],'port:AEJEA'),
  keyword('suez',pair('苏伊士运河','Suez Canal'),[6],suez),
  keyword('fir',pair('中东空域','Middle East Airspace'),[3],fir),
  keyword('wrs',pair('战争险附加费','War Risk Surcharge'),[5]),
  keyword('sand',pair('沙尘暴','Sandstorm'),[4]),
]
export const regions = [
  {name:pair('波斯湾','Persian Gulf'), eventIds:[1,4,5]},
  {name:pair('红海与亚丁湾','Red Sea & Gulf of Aden'), eventIds:[2,5]},
  {name:pair('中东飞行情报区','Middle East FIRs'), eventIds:[3]},
  {name:pair('苏伊士与东地中海','Suez & Eastern Mediterranean'), eventIds:[6]},
]
export const topLanes = ['CNSNZ-AEDXB','CNSNZ-SARUH','CNSNZ-NLAMS','HKHKG-GBLON','CNGGZ-TRIST','CNSNZ-EGCAI']
export const laneLabel = (id: string, lang: 'zh' | 'en') => {
  const lane = laneById[id]
  return lane ? [lane.origin,lane.destination].map(site => anchors[sites[site]]?.name[lang] ?? site.split(':')[1]).join(' → ') : id
}
export const selectedImpacts = (ids: string[]) => {
  const unique = new Map<string, LaneImpact>()
  events.filter(event => ids.includes(event.id)).flatMap(event => event.lanes).forEach(impact => {
    const key = impact.id + ':' + impact.mode
    const existing = unique.get(key)
    if (!existing || exposureRank[existing.exposure] < exposureRank[impact.exposure]) unique.set(key, impact)
  })
  return [...unique.values()].sort((a,b) => Number(b.verified) - Number(a.verified) || exposureRank[b.exposure] - exposureRank[a.exposure])
}
export const uniqueLanes = (items: LaneImpact[]) => [...new Set(items.map(item => item.id))]
const warehouseData = [
  ['city:AEDXB', 12, 9, 1240, 91], ['city:SARUH', 15, 10, 880, 82],
  ['city:NLAMS', 17, 12, 1480, 78], ['city:GBLON', 20, 12, 1020, 72],
  ['city:PLWAW', 22, 13, 760, 62], ['city:TRIST', 16, 10, 940, 69],
] as const
export const warehouses: OntologyNode[] = warehouseData.map(([anchor,dos,safetyStock,dailyOutbound,exposure]) => ({id:anchor,anchor,layer:3,dos,safetyStock,dailyOutbound,exposure}))
export const nodes: OntologyNode[] = [
  ...['city:CNSNZ','city:HKHKG','city:CNGGZ','city:CNDGG'].map(anchor => ({id:anchor,anchor,layer:0 as const,exposure:22})),
  ...['port:CNYTN','port:CNSHK','airport:SZX','airport:HKG'].map(anchor => ({id:anchor,anchor,layer:1 as const,exposure:46})),
  ...avoidanceIds.map((anchor,index) => ({id:anchor,anchor,layer:2 as const,exposure:[92,89,68,81][index]})),
  ...warehouses,
]
const graphLanes = lanes.flatMap(lane => Object.values(lane.modes).flatMap(data => data.paths.map(path => ({lane:lane.id, chain:[sites[lane.origin],...path.anchors,sites[lane.destination]]}))))
export const edges: OntologyEdge[] = nodes.flatMap(source => nodes.filter(target => target.layer === source.layer + 1).flatMap(target => {
  const shared = [...new Set(graphLanes.filter(({chain}) => chain.includes(source.anchor) && chain.includes(target.anchor)).map(({lane}) => lane))]
  return shared.length ? [{source:source.id,target:target.id,lanes:shared}] : []
}))
export const initialPersonas: AgentPersona[] = [
  ['plan',pair('华南总仓计划总监','South China planning director'),pair('重排出运批次并保护核心 SKU。','Re-sequence dispatches and protect critical SKUs.'),42,88],
  ['dubai',pair('迪拜中东区仓运营官','Dubai warehouse operations lead'),pair('优先守住安全库存与海湾交付。','Protect Gulf deliveries and the safety-stock floor.'),35,91],
  ['sea',pair('欧线海运订舱代理','Europe ocean booking agent'),pair('保留绕航舱位并控制甩柜。','Secure diversion capacity and limit rolled bookings.'),60,74],
  ['air',pair('中东空域全货机调度官','Middle East freighter dispatcher'),pair('评估绕飞时效并协调备降。','Assess detour schedules and coordinate alternates.'),56,80],
  ['customs',pair('欧洲阿姆斯特丹仓清关官','Amsterdam customs lead'),pair('加速保税转运和优先清关。','Expedite bonded transfers and priority clearance.'),38,67],
  ['finance',pair('供应链财务风控官','Supply-chain finance risk lead'),pair('管控附加费与资金占用。','Contain surcharges and working-capital exposure.'),29,86],
].map(([id, role, mandate, riskAppetite, priority]) => ({id,role,mandate,riskAppetite,priority,enabled:true} as AgentPersona))

const roundTitles = [pair('首轮冲击','Initial shock'),pair('级联传导','Cascading impact'),pair('终局演化','Network outcome')]
const narratives = [
  [pair('优先重排承诺订单，保留可用舱位。','Re-sequence urgent orders and retain available capacity.'),pair('提前激活海陆接驳与全货机运力。','Activate sea–land relays and freighter capacity early.'),pair('等待确认积压，准备冻结非必要补货。','Monitor backlogs and prepare to freeze discretionary replenishment.')],
  [pair('延迟逐步传导至海外仓，启动在途优先级。','Delays reach overseas warehouses. In-transit priority is activated.'),pair('替代枢纽分担积压，高优先级货物先行。','Alternate hubs absorb backlogs and clear priority freight first.'),pair('缺口扩至次级仓，临时加收附加费。','Shortfalls spread to secondary sites and surcharges rise.')],
  [pair('舱位逐步释放，补货节奏部分恢复。','Capacity gradually returns and replenishment partially recovers.'),pair('跨模式接驳稳定供货，保留常备冗余。','Multimodal relays stabilize supply and retain spare capacity.'),pair('跨区域库存跌破警戒，启动应急分配。','Regional inventory falls below thresholds and emergency allocation starts.')],
]
const partyActions = [
  pair('保护重点 SKU','Protect critical SKUs'),pair('释放应急仓容','Release contingency storage'),pair('锁定替代舱位','Reserve alternate capacity'),
  pair('协调备选班次','Coordinate alternate flights'),pair('优先安排清关','Prioritize customs clearance'),pair('重新核定附加费','Reprice surcharges'),
]
const roundTo = (value: number, places = 1) => Number(value.toFixed(places))
export function computeSimulation(selectedEventIds: string[], personas: AgentPersona[]): SimulationRound[] {
  const chosen = events.filter(event => selectedEventIds.includes(event.id))
  const active = personas.filter(persona => persona.enabled)
  const weight = active.reduce((sum,p) => sum + p.priority,0)
  const appetite = weight ? active.reduce((sum,p) => sum + p.riskAppetite*p.priority,0)/weight : 18
  const readiness = weight/(personas.length*100 || 1)
  const pressure = chosen.reduce((sum,event) => sum+event.score,0)/6
  return roundTitles.map((title, index) => {
    const pivot = Math.round(Math.min(43, Math.max(0, 8+appetite*0.34+readiness*6+index-(chosen.length ? 2 : 8))))
    const tail = chosen.length ? Math.round(4+pressure*0.24+(1-readiness)*10+index-(appetite-40)*0.05) : 0
    const probabilities = [100-pivot-tail,pivot,tail]
    return { title, round:index+1, window:['T+48h','T+7d','T+14d'][index], branches: probabilities.map((probability,track) => {
      const delay = roundTo(Math.max(0,pressure*(0.10+index*0.04)*[1,0.57,1.65][track]*(1.2-readiness*0.22)))
      const dos = Object.fromEntries(warehouses.map(warehouse => {
        const related = chosen.filter(event => event.lanes.some(lane => sites[laneById[lane.id].destination] === warehouse.anchor)).length
        return [warehouse.id, roundTo(Math.max(0, warehouse.dos! - delay*warehouse.exposure/100*(related ? 0.7+related*0.12 : 0)))]
      }))
      return {id:`r${index+1}-b${track}`,track,probability,delay,dos,cost:Math.round(delay*(9000+pressure*90)*[1,1.33,1.7][track]),
        summary:chosen.length ? narratives[index][track] : pair('无事件输入，库存与时效维持基线。','No event inputs. Inventory and lead time remain at baseline.'),
        payoffs:active.map(persona => ({personaId:persona.id,action:partyActions[initialPersonas.findIndex(p=>p.id===persona.id)],payoff:Math.round((persona.priority/100)*(track===1 ? 14+persona.riskAppetite*0.19 : 9)-delay*(1.1+(100-persona.riskAppetite)/100))}))}
    })}
  })
}

const sourcePorts: Record<string,string> = {CNSNZ:'port:CNYTN',HKHKG:'port:CNSHK',CNGGZ:'port:CNNSA',CNDGG:'port:CNYTN'}
const sourceAir: Record<string,string> = {CNSNZ:'airport:SZX',HKHKG:'airport:HKG',CNGGZ:'airport:CAN',CNDGG:'airport:SZX'}
type RouteTemplate = [string, ReturnType<typeof pair>, Mode, string[], number, number, number]
export function getRouteOptions(laneId: string, avoidedAnchors: string[]): RouteOption[] {
  const lane = laneById[laneId]
  if (!lane) return []
  const [from,to] = lane.id.split('-')
  const start = sites[lane.origin]
  const end = sites[lane.destination]
  const port = sourcePorts[from]
  const air = sourceAir[from]
  const sea = [port,'chokepoint:singapore-strait','chokepoint:strait-of-malacca']
  const cape = [...sea,'chokepoint:cape-of-good-hope']
  const baselineMode = (lane.modes.sea ? 'sea' : lane.modes.air ? 'air' : Object.keys(lane.modes)[0]) as Mode
  const main = lane.modes[baselineMode]?.paths.find(path => path.role === 'primary') ?? lane.modes[baselineMode]?.paths[0]
  const result = (template: RouteTemplate, baseline = false, modeled = true): RouteOption => {
    const [id,title,mode,chain,deltaDays,costMultiplier,resilience] = template
    const points = [start,...chain,end].filter((anchor,index,array) => anchors[anchor] && anchor !== array[index-1])
    const blocked = avoidedAnchors.filter(anchor => points.includes(anchor))
    return {id,title,mode,anchors:points,deltaDays,costMultiplier,resilience:Math.max(10,resilience-blocked.length*24),blocked,baseline,modeled}
  }
  const baseline = result(['baseline',pair('基准线路','Baseline route'),baselineMode,main?.anchors ?? [],0,1,56],true,false)
  const gulf = ['AEDXB','SARUH'].includes(to)
  const europeanPort = ({NLAMS:'port:NLRTM',GBLON:'port:GBFXT',TRIST:'port:TRAMR',EGCAI:'port:EGALY'} as Record<string,string>)[to]
  const destinationAir = ({AEDXB:'airport:DXB',SARUH:'airport:RUH',NLAMS:'airport:AMS',GBLON:'airport:LHR',TRIST:'airport:IST',EGCAI:'airport:CAI'} as Record<string,string>)[to]
  let alternatives: RouteTemplate[] = []
  if (gulf) {
    alternatives = [
      ['fujairah',pair('富查伊拉东岸接驳','Fujairah east-coast relay'),'sea-land',[...sea,'port:AEFJR'],to==='AEDXB'?2.5:3.5,1.18,91],
      ['salalah',pair('塞拉莱前置海陆中转','Salalah sea–land relay'),'sea-land',[...sea,'port:OMSLL'],5,1.26,88],
      ['sea-air',pair('豪尔费坎海空联运','Khor Fakkan sea–air transfer'),'sea-air',[...sea,'port:AEKLF','airport:DXB',destinationAir],-8,2.42,77],
      ['freighter',pair('中东全货机备选','Gulf freighter alternative'),'air',[air,fir,destinationAir],-14,4.15,69],
    ]
  } else if (europeanPort) {
    const onward = to==='TRIST' || to==='EGCAI' ? ['chokepoint:strait-of-gibraltar','sea:mediterranean-sea'] : []
    alternatives = [
      ['cape',pair('好望角海运绕行','Cape of Good Hope ocean diversion'),'sea',[...cape,...onward,europeanPort],to==='EGCAI'?13:9.5,1.27,94],
      ['relay',pair('富查伊拉海空联运','Fujairah sea–air transfer'),'sea-air',[...sea,'port:AEFJR','airport:DXB',fir,destinationAir],-10,2.66,81],
      ['air-detour',pair('非洲转接全货机','Freighter via East Africa'),'air',[air,'airport:ADD',destinationAir],-17,4.35,86],
      to==='TRIST' || to==='EGCAI'
        ? ['mersin',pair('梅尔辛多式联运','Mersin multimodal relay'),'sea-land',to==='TRIST' ? [...cape,...onward,'port:TRMER'] : [...cape,...onward,'port:TRMER','port:EGALY'],11,1.36,89]
        : ['rail',pair('中欧陆铁联运','China–Europe rail'),'rail',['rail-terminal:CNGGZ','border-crossing:CNAKL','country:KZ','country:RU','country:BY','border-crossing:PLMAA','rail-terminal:DEDUI'],-5,1.82,82],
    ]
  } else {
    const paths = Object.entries(lane.modes).flatMap(([mode,data]) => data.paths.map(path => ({path,mode:mode as Mode}))).filter(({path})=>path.id!==main?.id)
    const ranked = [...paths].sort((a,b) => a.path.anchors.filter(id=>avoidedAnchors.includes(id)).length-b.path.anchors.filter(id=>avoidedAnchors.includes(id)).length)
    alternatives = ranked.slice(0,4).map(({mode,path},index) => [path.id,pair(`参考路径 ${path.id.split('.').at(-1)}`,`Reference path ${path.id.split('.').at(-1)}`),mode,path.anchors,mode==='air'?-12+index:3+index*2,mode==='air'?3.7+index*.12:1.17+index*.12,86-index*3])
    const modeled: RouteTemplate[] = []
    const gulfAirports: Record<string,string> = {AEDXB:'airport:DXB',SARUH:'airport:RUH',QADOH:'airport:DOH'}
    if (['AEDXB','SARUH','KWKWI','QADOH','BHAMH','OMMCT'].includes(to) && port) {
      modeled.push(
        ['fallback-salalah',pair('塞拉莱海陆接驳','Salalah sea–land relay'),'sea-land',[...sea,'port:OMSLL'],5.5,1.27,88],
        ['fallback-fujairah',pair('富查伊拉东岸接驳','Fujairah east-coast relay'),'sea-land',[...sea,'port:AEFJR'],4,1.21,91],
        ['fallback-dubai-air',pair('迪拜航空接驳','Dubai air relay'),'air',[air,fir,'airport:DXB',...(gulfAirports[to] ? [gulfAirports[to]] : [])],-9,3.45,73],
      )
    }
    if (to==='EGCAI' && air && port) {
      modeled.push(
        ['fallback-cape-egypt',pair('好望角至亚历山大港','Cape diversion to Alexandria'),'sea',[...cape,'chokepoint:strait-of-gibraltar','port:EGALY'],11,1.24,88],
        ['fallback-egypt-air',pair('亚的斯亚贝巴至开罗空运','Air cargo via Addis Ababa'),'air',[air,'airport:ADD','airport:CAI'],-12,3.57,84],
        ['fallback-egypt-road',pair('梅尔辛至亚历山大海陆联运','Mersin to Alexandria relay'),'sea-land',['rail-terminal:CNDGG','port:TRMER','sea:mediterranean-sea','port:EGALY'],3.5,1.17,86],
      )
    }
    if (to==='JOAMM' && air && port) {
      modeled.push(
        ['fallback-amman-air',pair('开罗至安曼空运','Air cargo via Cairo'),'air',[air,'airport:ADD','airport:CAI','airport:AMM'],-11,3.66,86],
        ['fallback-amman-salalah',pair('塞拉莱海陆联运','Salalah sea–land relay'),'sea-land',[...sea,'port:OMSLL','port:AEFJR','city:SARUH'],7,1.42,88],
      )
    }
    if (to==='ETADD' && air && port) {
      modeled.push(['fallback-addis-air',pair('亚的斯亚贝巴全货机备选','Addis Ababa freighter alternative'),'air',[air,'airport:CPT','airport:ADD'],-10,3.65,81])
    }
    alternatives = [...alternatives,...modeled].slice(0,4)
  }
  return [baseline,...alternatives.map(template=>result(template,false,!template[0].startsWith(laneId+'.')))]
}

export const strategies: NodeStrategy[] = [
  {id:'salalah',anchor:'port:OMSLL',title:pair('塞拉莱外溢前置仓','Salalah overflow hub'),description:pair('在阿曼建立前置仓，绕过霍尔木兹海峡补给海湾市场。','Pre-position inventory in Oman to serve Gulf markets outside the Hormuz crossing.'),coverage:{'city:AEDXB':5,'city:SARUH':6},resilience:10,delay:2.2,quarterlyCost:137000,investment:210000},
  {id:'fujairah',anchor:'port:AEFJR',title:pair('富查伊拉东岸接驳仓','Fujairah east-coast relay'),description:pair('以 24 小时公路接驳补给迪拜与沙特区域仓。','Relay freight by road to Dubai within 24 hours and onward to Saudi stock points.'),coverage:{'city:AEDXB':7,'city:SARUH':3},resilience:9,delay:1.9,quarterlyCost:126000,investment:173000},
  {id:'benelux',anchor:'port:NLRTM',title:pair('鹿特丹 / 阿姆斯特丹缓冲库存','Rotterdam / Amsterdam buffer'),description:pair('增加 14 DOS 保税库存，支持欧洲仓跨区调拨。','Add 14 days of bonded inventory and enable transfers to European warehouses.'),coverage:{'city:NLAMS':14,'city:GBLON':4,'city:PLWAW':5},resilience:9,delay:1.2,quarterlyCost:184000,investment:250000},
  {id:'mersin',anchor:'port:TRMER',title:pair('梅尔辛地中海中转枢纽','Mersin Mediterranean hub'),description:pair('串联海运、铁路与公路，分流东地中海货量。','Connect sea, rail and road to redistribute Eastern Mediterranean volumes.'),coverage:{'city:TRIST':8,'city:NLAMS':2,'city:PLWAW':3},resilience:7,delay:1.5,quarterlyCost:96000,investment:120000},
]
export function computeResilience(strategyIds: string[], dos: Record<string,number>, disruptionDelay: number) {
  const active = strategies.filter(strategy=>strategyIds.includes(strategy.id))
  const sum = (key: 'resilience'|'delay'|'quarterlyCost'|'investment') => active.reduce((total,strategy)=>total+strategy[key],0)
  const before = Object.fromEntries(warehouses.map(w=>[w.id,dos[w.id] ?? w.dos!]))
  const after = Object.fromEntries(warehouses.map(w=>[w.id,roundTo(before[w.id]+active.reduce((total,strategy)=>total+(strategy.coverage[w.id] ?? 0),0))]))
  const risk = (values: Record<string,number>) => warehouses.reduce((total,w)=>total+Math.max(0,w.safetyStock!+3-values[w.id])*w.dailyOutbound!,0)
  const remaining = risk(after)
  const original = risk(before)
  const score = Math.max(40,Math.round(79-disruptionDelay*3.2))
  const delay = roundTo(Math.min(disruptionDelay,sum('delay')))
  const cost = sum('quarterlyCost')
  const net = (original-remaining)*20+delay*108000-cost
  const sla = Math.max(65,roundTo(99-disruptionDelay*1.35))
  return {before,after,score,afterScore:Math.min(99,score+sum('resilience')),delay,stockout:original?Math.round((remaining-original)/original*100):0,
    sla,afterSla:Math.min(99.5,roundTo(sla+delay*1.23)),roi:cost?Math.round(net/cost*100):0,payback:net>0?roundTo(sum('investment')/net*3):null, quarterlyNet:Math.round(net)}
}
