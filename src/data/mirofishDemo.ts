import { pair as p } from '../i18n'
import { entityTypeLabels } from '../services/simulationContext'
import type { AgentPersona, OntologyGraph, OntologyNode, RelationType } from '../types'
import { fir, hormuz, lanes, mandeb, sites, suez } from './demoScenario'

const china = p('中国', 'China')
const uae = p('阿联酋', 'United Arab Emirates')
const oman = p('阿曼', 'Oman')
const saudi = p('沙特阿拉伯', 'Saudi Arabia')
const egypt = p('埃及', 'Egypt')
const southAfrica = p('南非', 'South Africa')
const ethiopia = p('埃塞俄比亚', 'Ethiopia')
const turkiye = p('土耳其', 'Türkiye')
const regional = p('中东非航线', 'MEA corridor')

function entity(id: string, type: OntologyNode['type'], name: OntologyNode['name'], country: OntologyNode['country'],
  column: number, row: number, capability: OntologyNode['capability'], constraint: OntologyNode['constraint'],
  refs: string[], inventoryAnchor?: string): OntologyNode {
  return { id, type, name, country, capability, constraint, anchors: refs, inventoryAnchor, position: [110 + column * 202, 56 + row * 102] }
}

const nodes: OntologyNode[] = [
  // Origin / Supply (China)
  entity('south', 'supply', p('华南制造与集货', 'South China consolidation'), china, 0, 0.8, p('统筹华南中东非订单、核心 SKU 与运力采购', 'Coordinates South China MEA orders, critical SKUs and capacity procurement'), p('核心客户已承诺交付不可顺延', 'Firm delivery commitments for core customers'), ['city:CNSNZ', 'city:CNGGZ']),
  entity('hk', 'supply', p('香港集拼中心', 'Hong Kong consolidation'), china, 0, 2.2, p('中东非拼箱与全货机集货', 'Consolidates LCL and MEA air cargo'), p('跨境车队预约窗口', 'Cross-border trucking appointments'), ['city:HKHKG']),
  entity('cn-broker', 'clearance', p('华南出口报关行', 'South China customs'), china, 0, 3.6, p('出口申报和监管仓衔接', 'Export declarations and supervised storage handoff'), p('查验窗口与单证齐备', 'Inspection windows and complete filings'), ['city:CNSNZ']),

  // Export Hubs & Warehouses
  entity('yantian', 'hub', p('盐田港', 'Yantian port'), china, 1, 0.2, p('中东海湾、红海与非洲集装箱干线', 'Container services to the Gulf, Red Sea and Africa'), p('出口集港与船期窗口', 'Gate-in and vessel windows'), ['port:CNYTN']),
  entity('sz-warehouse', 'warehouse', p('深圳出口监管仓', 'Shenzhen export warehouse'), china, 1, 1.4, p('出口监管、装箱与预集货', 'Supervised export storage and pre-consolidation'), p('监管货须按申报批次出区', 'Supervised cargo leaves in declared batches'), ['city:CNSNZ']),
  entity('hk-warehouse', 'warehouse', p('香港出口监管仓', 'Hong Kong export warehouse'), china, 1, 2.6, p('航空货物安检和暂存', 'Air cargo screening and staging'), p('受截单与安检排班约束', 'Cutoff and screening schedules apply'), ['city:HKHKG']),
  entity('hk-airport', 'hub', p('香港国际机场', 'Hong Kong airport'), china, 1, 3.8, p('中东非全货机与腹舱出运', 'MEA freighter and belly capacity'), p('配载与货站安检约束', 'Load planning and cargo screening'), ['airport:HKG']),

  // Carriers
  entity('sea-fast', 'carrier', p('湾外与好望角绕航船司', 'Outside-Gulf & Cape diversion carrier'), regional, 2, 0.4, p('预留塞拉莱/富查伊拉湾外改靠及好望角绕航船期', 'Reserves Salalah/Fujairah outside-Gulf and Cape diversion sailings'), p('舱位与战争险/燃油附加费受长约约束', 'Capacity and war-risk/bunker surcharges are contract-bound'), ['chokepoint:cape-of-good-hope', 'port:OMSLL']),
  entity('sea-watch', 'carrier', p('红海与海湾干线船司', 'Red Sea & Gulf mainline carrier'), regional, 2, 1.6, p('承运霍尔木兹、红海及苏伊士常规直航班期', 'Operates regular Hormuz, Red Sea and Suez mainline loops'), p('无战争险不得通过暴露水道', 'War-risk cover required in exposed waters'), ['sea:red-sea']),
  entity('gulf-air', 'carrier', p('中东非全货机航司', 'MEA freighter carrier'), uae, 2, 2.8, p('承运香港/深圳至迪拜、利雅得与开罗全货机', 'Operates freighter loops to Dubai, Riyadh and Cairo'), p('避让航路、机组值勤与备降机场', 'Avoidance routes, crew duty and alternates'), ['airport:DXB', 'airport:RUH']),
  entity('road', 'carrier', p('海湾与非洲跨境车队', 'Gulf & Africa cross-border trucks'), regional, 2, 4.0, p('阿联酋—沙特及南非港到仓公路接驳', 'UAE–Saudi and Southern Africa port-to-warehouse relays'), p('跨境合规、时窗与保税封签', 'Cross-border clearance, slots and bonded seals'), ['port:AEFJR', 'port:OMSLL']),

  // Bottlenecks & Buffer Warehouses
  entity('hormuz', 'bottleneck', p('霍尔木兹海峡', 'Strait of Hormuz'), regional, 3, 0.2, p('阿拉伯湾海运入口', 'Ocean access to the Gulf'), p('入口受限时须改用湾外港', 'Restricted entry requires an outside-Gulf port'), [hormuz]),
  entity('mandeb', 'bottleneck', p('曼德海峡', 'Bab el-Mandeb'), regional, 3, 1.2, p('印度洋至红海及东非入口', 'Indian Ocean entrance to the Red Sea and East Africa'), p('同船期安全与通行窗口约束', 'Security and transit windows constrain sailings'), [mandeb]),
  entity('suez', 'bottleneck', p('苏伊士运河', 'Suez Canal'), egypt, 3, 2.2, p('红海至埃及与东地中海通道', 'Passage linking the Red Sea to Egypt and Eastern Med'), p('受排队、保险与通行限制影响', 'Queueing, insurance and transit restrictions'), [suez]),
  entity('fir', 'bottleneck', p('中东 FIR 空域', 'Middle East FIR'), regional, 3, 3.2, p('中东非航空中转及过境航路', 'MEA hub connections and overflight corridors'), p('空域许可与可用替代航路', 'Airspace clearances and available alternates'), [fir]),
  entity('cape', 'bottleneck', p('好望角与南非航段', 'Cape of Good Hope corridor'), southAfrica, 3, 4.2, p('南部非洲与绕航远洋走廊', 'Southern Africa and diversion ocean corridor'), p('冬季大风浪及沿岸靠泊积压', 'Winter swells and coastal berth backlogs'), ['chokepoint:cape-of-good-hope']),
  entity('fujairah', 'warehouse', p('富查伊拉缓冲仓', 'Fujairah buffer warehouse'), uae, 3, 5.2, p('湾外港卸货后短驳至迪拜', 'Short road relay into Dubai from outside the Gulf'), p('应急仓容与卡车时窗有限', 'Limited overflow slots and trucking windows'), ['port:AEFJR']),

  // MEA Gateways & Clearance
  entity('jebel', 'hub', p('杰贝阿里港', 'Jebel Ali port'), uae, 4, 0.2, p('迪拜海运至自贸区交接', 'Dubai maritime gateway into the free zone'), p('湾内航路及集卡预约', 'Gulf access and truck appointments'), ['port:AEJEA']),
  entity('jeddah', 'hub', p('吉达伊斯兰港', 'Jeddah Islamic Port'), saudi, 4, 1.25, p('红海侧沙特与东非转运枢纽', 'Red Sea gateway for Saudi Arabia and East Africa feeders'), p('泊位集中到港与查验队列', 'Bunched arrivals and customs inspection queues'), ['port:SAJED']),
  entity('dxb', 'hub', p('迪拜国际机场', 'Dubai airport'), uae, 4, 2.3, p('中东非全货机接驳枢纽', 'MEA freighter transfer hub'), p('受中东空域及起降时窗限制', 'Regional airspace and slot restrictions'), ['airport:DXB']),
  entity('durban', 'hub', p('德班港', 'Durban port'), southAfrica, 4, 3.35, p('南部非洲深水集装箱门户港', 'Southern Africa deep-sea container gateway'), p('码头设备故障与等泊拥堵', 'Terminal equipment downtime and berth waits'), ['port:ZADUR']),
  entity('salalah', 'warehouse', p('塞拉莱前置仓', 'Salalah forward warehouse'), oman, 4, 4.4, p('湾外卸货后接驳沙特与东非', 'Receives outside-Gulf cargo for Saudi and East Africa relay'), p('跨境时窗和转关许可', 'Cross-border windows and transit permits'), ['port:OMSLL']),
  entity('uae-broker', 'clearance', p('迪拜清关代理', 'Dubai transit broker'), uae, 4, 5.4, p('JAFZA 保税转关与湾外转运', 'JAFZA bonded transit and outside-Gulf transfers'), p('保税资质和封签完整', 'Bonded status and intact seals required'), ['city:AEDXB']),

  // MEA Warehouses & Clearance
  entity('jafza', 'warehouse', p('迪拜 JAFZA 保税仓', 'Dubai JAFZA bonded warehouse'), uae, 5, 0.2, p('海湾核心 SKU 补货与保税缓冲', 'Gulf critical SKU replenishment and bonded storage'), p('库容上限及安全库存底线', 'Storage capacity and a hard safety-stock floor'), ['city:AEDXB'], 'city:AEDXB'),
  entity('riyadh', 'warehouse', p('利雅得完税分拨仓', 'Riyadh duty-paid warehouse'), saudi, 5, 1.3, p('沙特境内末端分拨', 'Domestic distribution across Saudi Arabia'), p('仅收已完成进口申报货物', 'Receives released imports only'), ['city:SARUH'], 'city:SARUH'),
  entity('cairo', 'warehouse', p('开罗区域分拨仓', 'Cairo regional warehouse'), egypt, 5, 2.4, p('埃及与北非区域补货分拨', 'Egypt and North Africa regional replenishment'), p('受苏伊士港口提箱与清关周期约束', 'Constrained by Suez port release and customs lead times'), ['city:EGCAI', 'port:EGPSD'], 'city:EGCAI'),
  entity('johannesburg', 'warehouse', p('约翰内斯堡完税仓', 'Johannesburg duty-paid warehouse'), southAfrica, 5, 3.5, p('南部非洲核心市场分拨', 'Southern Africa core market distribution'), p('依赖德班港铁路/公路内陆接驳', 'Depends on Durban inland rail/road relay'), ['city:ZAJNB'], 'city:ZAJNB'),
  entity('addis', 'warehouse', p('亚的斯亚贝巴东非仓', 'Addis Ababa East Africa warehouse'), ethiopia, 5, 4.6, p('东非区域备货与项目交付', 'East Africa regional staging and project delivery'), p('受红海支线班期与内陆转关影响', 'Exposed to Red Sea feeder schedules and inland transit'), ['city:ETADD'], 'city:ETADD'),
  entity('istanbul', 'warehouse', p('伊斯坦布尔完税仓', 'Istanbul duty-paid warehouse'), turkiye, 5, 5.6, p('安纳托利亚与东地中海分拨', 'Anatolia and Eastern Mediterranean distribution'), p('再出口须重新申报', 'Re-exports require a new declaration'), ['city:TRIST'], 'city:TRIST'),

  // Regional Delivery Centers
  entity('gulf', 'delivery', p('中东区域交付中心', 'Middle East delivery center'), uae, 6, 1.0, p('统筹海湾与红海核心客户承诺订单', 'Allocates stock to committed Gulf and Red Sea orders'), p('紧急运费授权与客户 SLA', 'Emergency spend authority and service commitments'), ['city:AEDXB', 'city:SARUH']),
  entity('africa-hub', 'delivery', p('非洲区域交付中心', 'Africa delivery center'), southAfrica, 6, 3.6, p('协调北非、东非与南部非洲交付配额', 'Coordinates North, East and Southern Africa delivery quotas'), p('跨国清关周期与区域安全库存底线', 'Cross-border clearance cycles and regional safety stock'), ['city:ZAJNB', 'city:ETADD', 'city:EGCAI']),
  entity('sa-broker', 'clearance', p('沙特清关代理', 'Saudi customs broker'), saudi, 6, 2.2, p('海空及公路口岸进口清关', 'Clears sea, air and road imports into Saudi Arabia'), p('商品注册与边境预约', 'Product registration and border bookings'), ['port:SADMM', 'port:SAJED']),
]

const routeAnchors = lanes.map(lane => ({
  id: lane.id,
  anchors: new Set([sites[lane.origin], sites[lane.destination], ...Object.values(lane.modes).flatMap(mode => mode.paths.flatMap(path => path.anchors))]),
}))
const lookup = new Map(nodes.map(node => [node.id, node]))

const relationGroups: Record<RelationType, string[]> = {
  REPLENISHES: [
    'south:sz-warehouse', 'hk:hk-warehouse', 'sz-warehouse:yantian', 'hk-warehouse:hk-airport',
    'yantian:jebel', 'yantian:jeddah', 'yantian:durban',
    'hk-airport:dxb',
    'jebel:jafza', 'dxb:jafza', 'dxb:riyadh', 'dxb:cairo',
    'jeddah:riyadh', 'jeddah:cairo', 'jeddah:addis', 'jeddah:istanbul',
    'durban:johannesburg',
    'jafza:gulf', 'riyadh:gulf', 'istanbul:gulf',
    'cairo:africa-hub', 'johannesburg:africa-hub', 'addis:africa-hub',
  ],
  TRANSFERS_TO: [
    'fujairah:jafza', 'salalah:riyadh', 'salalah:addis', 'jafza:riyadh',
  ],
  OPERATES_ON: [
    'sea-fast:yantian', 'sea-fast:durban', 'sea-fast:salalah',
    'sea-watch:yantian', 'sea-watch:jebel', 'sea-watch:jeddah',
    'gulf-air:hk-airport', 'gulf-air:dxb',
    'road:fujairah', 'road:salalah', 'road:riyadh', 'road:johannesburg',
  ],
  CLEARS_AT: [
    'cn-broker:sz-warehouse', 'cn-broker:hk-warehouse',
    'uae-broker:jafza', 'uae-broker:fujairah',
    'sa-broker:riyadh', 'sa-broker:jeddah',
  ],
  FALLBACK_FOR: [
    'fujairah:jebel', 'salalah:jebel', 'salalah:jeddah', 'sea-fast:sea-watch',
  ],
  EXPOSED_TO: [
    'sea-watch:hormuz', 'sea-watch:mandeb', 'sea-watch:suez',
    'jebel:hormuz', 'jeddah:mandeb', 'jeddah:suez',
    'gulf-air:fir', 'dxb:fir',
    'durban:cape', 'sea-fast:cape',
  ],
}

export const demoOntology: OntologyGraph = {
  nodes,
  edges: Object.entries(relationGroups).flatMap(([type, connections]) => connections.map(connection => {
    const [source, target] = connection.split(':')
    const from = lookup.get(source)!
    const to = lookup.get(target)!
    const laneIds = routeAnchors.filter(route => {
      const matchesFrom = from.anchors.some(anchor => route.anchors.has(anchor))
      const matchesTo = to.anchors.some(anchor => route.anchors.has(anchor))
      return from.anchors.length && to.anchors.length ? matchesFrom && matchesTo : matchesFrom || matchesTo
    }).map(route => route.id)
    return { source, target, type: type as RelationType, lanes: laneIds }
  })),
}

const persona = (entityId: string, stance: AgentPersona['stance'],
  historicalBasis: AgentPersona['historicalBasis'], redLine: AgentPersona['role'], constraint: AgentPersona['role'],
  ...actionSpace: AgentPersona['actionSpace']): AgentPersona => {
  const node = lookup.get(entityId)!
  const typeLabel = entityTypeLabels[node.type]
  return {
    id: entityId,
    entityId,
    role: node.name,
    organization: p(`${node.country.zh} · ${typeLabel.zh}`, `${node.country.en} · ${typeLabel.en}`),
    stance,
    historicalBasis,
    strategicRedLines: [redLine],
    constraints: [constraint, node.constraint],
    actionSpace,
    enabled: true,
  }
}

export const demoPersonas: AgentPersona[] = [
  persona('yantian', 'balanced',
    p('节点画像：华南主出口深水集装箱港，在中东海湾、红海与非洲班期改港时承担出口集港与优先装船协调。', 'Node profile: South China deep-sea container gateway managing export gate-in and priority vessel loading during MEA schedule shifts.'),
    p('无完整出口申报与已确认船期舱位不得放行进港。', 'Block gate-in without complete export filings and confirmed vessel space.'),
    p('受堆场密度、截关时间及干线泊位窗口约束。', 'Constrained by yard density, customs cutoffs and mainline berth windows.'),
    p('维持常规集港排班，暂停未确认航次的重箱进港', 'Maintain standard gate-in schedules and hold containers for unconfirmed sailings'),
    p('为核心 SKU 开设绿色集港通道并优先配载可用干线', 'Open priority gate-in lanes for critical SKUs and load confirmed mainline sailings'),
    p('提前释放外堆场预集箱位，优先保障湾外改靠及非洲替代航次装船', 'Release pre-staged yard slots early to prioritize outside-Gulf and Africa alternate loadings')),
  persona('jebel', 'conservative',
    p('节点画像：迪拜核心海运门户港，负责湾内干线接卸与自贸区集卡交接；霍尔木兹受限时需配合湾外分流。', 'Node profile: Dubai maritime gateway handling Gulf mainline discharge and free-zone truck handoffs; coordinates outside-Gulf diversion when Hormuz is restricted.'),
    p('湾内航路未获通行与战争险确认前，不得强行靠泊高风险航次。', 'Bar high-risk Gulf calls until transit clearance and war-risk cover are confirmed.'),
    p('受湾内航道通行、码头泊位及自贸区集卡预约时窗约束。', 'Constrained by Gulf access, berth availability and free-zone truck appointment windows.'),
    p('保留湾内常规泊位计划，等待航道通行及保险状态明朗', 'Hold Gulf berth plans pending transit clearance and insurance confirmation'),
    p('将核心补货货柜优先匹配自贸区预约提箱窗口', 'Prioritize free-zone truck appointments for critical replenishment containers'),
    p('触发湾外分流预案，联动富查伊拉与塞拉莱接卸并转公路短驳', 'Trigger outside-Gulf diversion protocols with Fujairah and Salalah discharge relays')),
  persona('jeddah', 'balanced',
    p('节点画像：红海核心枢纽港，承接沙特西部、埃及及东非中转货量，在曼德海峡波动时协调泊位与支线衔接。', 'Node profile: Red Sea gateway serving Saudi Arabia, Egypt and East Africa transshipment; coordinates berths and feeders during Bab-el-Mandeb swings.'),
    p('未完成安全查验与转运单证核验的货柜不得进入优先提离区。', 'Do not move containers into priority pickup zones without cleared transit paperwork.'),
    p('受集中到港泊位队列及沙特海关查验窗口约束。', 'Constrained by bunched vessel queues and Saudi customs inspection windows.'),
    p('按原靠泊顺序卸船，延误航次顺延至下一空闲泊位', 'Discharge in scheduled order and queue delayed vessels for the next open berth'),
    p('为核心 SKU 与东非转运批次开辟优先泊位与快速提箱通道', 'Open priority berth and fast-evacuation lanes for critical SKUs and East Africa feeders'),
    p('联动塞拉莱前置仓分流红海积压货量并提前锁定利雅得公路接驳', 'Coordinate Salalah overflow diversions and pre-lock Riyadh road relays')),
  persona('dxb', 'balanced',
    p('节点画像：中东非核心航空货运枢纽，在区域 FIR 空域收紧时协调全货机起降时隙、货站安检与机坪转运。', 'Node profile: MEA air cargo hub managing freighter slots, cargo screening and ramp transfers during regional FIR restrictions.'),
    p('未取得合规空域批复或超货站安检负荷的货班不得放行配载。', 'Do not clear flights without valid airspace permits or within screening capacity limits.'),
    p('受区域空域流控、夜间起降时刻及温控机坪作业时窗约束。', 'Constrained by regional airspace flow control, curfew slots and ramp handling windows.'),
    p('维持现有机坪转运排班，暂缓候补货班地面保障', 'Maintain baseline ramp schedules and defer ground handling for standby freighters'),
    p('为核心 SKU 绕飞全货机预留优先卸机与快速安检通道', 'Reserve priority ramp unloading and fast screening lanes for rerouted critical freighters'),
    p('锁定备用夜间起降时刻并打通迪拜 JAFZA 保税仓直提接驳', 'Lock alternate night slots and activate direct ramp-to-JAFZA bonded transfers')),
  persona('durban', 'conservative',
    p('节点画像：南部非洲核心深水港，承接好望角航线集装箱卸船及至约翰内斯堡的铁路/公路内陆接驳。', 'Node profile: Southern Africa deep-sea container gateway handling Cape-route discharge and inland rail/road relays to Johannesburg.'),
    p('风浪超限或岸桥故障期间严禁超负荷靠泊作业。', 'Suspend berth operations during severe swells or crane safety limits.'),
    p('受岸桥可用率、堆场密度与内陆集卡/铁路发运窗口约束。', 'Constrained by crane availability, yard density and inland rail/truck dispatch windows.'),
    p('维持现有锚地排队顺序，待设备与海况恢复后常规卸船', 'Hold anchorage queue order and resume standard discharge once conditions clear'),
    p('为核心备货柜安排优先泊位与约堡直达公路短驳', 'Allocate priority berth slots and direct road shuttles to Johannesburg for critical lots'),
    p('联动周边港口分流并提前预留内陆铁路专列疏港', 'Coordinate overflow port calls and pre-book inland rail evacuation trains')),
  persona('jafza', 'conservative',
    p('节点画像：迪拜 JAFZA 保税缓冲仓，承担海湾区域核心 SKU 保税存储与安全库存兜底，到货延误时按分级配给释放库存。', 'Node profile: Dubai JAFZA bonded warehouse safeguarding critical Gulf SKU buffers and rationing stock when inbound replenishments slip.'),
    p('任何跨区调拨都不得击穿核心 SKU 安全库存红线。', 'No outbound allocation may breach the critical SKU safety-stock floor.'),
    p('受保税库容上限、预约收货月台及自贸区出库批复约束。', 'Constrained by bonded storage capacity, receiving dock slots and free-zone release permits.'),
    p('冻结非核心分拨，划定安全库存专柜并仅保障现货配给', 'Ring-fence safety stock, freeze noncritical dispatch and ration on-hand inventory'),
    p('向富查伊拉缓冲仓申请分批公路补货，优先补充高周转 SKU', 'Request staged road replenishment from Fujairah buffer warehouse for fast-moving SKUs'),
    p('提前锁定湾外应急保税仓容与加密接驳月台，建立双通道补货', 'Reserve outside-Gulf overflow capacity and high-frequency receiving docks for dual-channel intake')),
  persona('fujairah', 'balanced',
    p('节点画像：位于霍尔木兹海峡外的阿联酋应急缓冲仓，海湾入口受限时承接湾外港卸货并组织迪拜方向保税短驳。', 'Node profile: Outside-Gulf UAE buffer warehouse receiving diverted cargo outside Hormuz for bonded road relays into Dubai.'),
    p('未贴附完整保税封签与转关单证的货物不得发运跨境短驳。', 'Do not dispatch bonded road relays without intact seals and complete transit paperwork.'),
    p('应急堆存仓容、重型集卡发车时窗及港区短驳周转受限。', 'Overflow storage capacity, heavy-truck dispatch slots and port-to-warehouse turnarounds are limited.'),
    p('保持常规中转仓容，仅接收已提前预约的湾外转运货柜', 'Maintain standard transit bays and accept pre-booked outside-Gulf relay containers only'),
    p('腾出应急保税库区，按批次编组发往迪拜 JAFZA 保税仓的短驳车队', 'Open overflow bonded bays and dispatch batched road relays to Dubai JAFZA'),
    p('全量启用湾外应急缓冲库容并锁定专属跨境车队循环接驳', 'Activate full overflow bonded capacity and lock dedicated cross-emirate shuttle fleets')),
  persona('salalah', 'balanced',
    p('节点画像：阿曼湾外前置缓冲仓，在红海或霍尔木兹扰动时承接海运改靠卸货，并组织至利雅得与东非的接驳。', 'Node profile: Outside-Gulf Oman forward warehouse receiving diverted ocean cargo and staging relays into Riyadh and East Africa.'),
    p('缺乏沙特商品合规文件与边境转关批文时禁止放行北上车队。', 'Block northbound road dispatches lacking Saudi product compliance and border transit permits.'),
    p('受阿曼—沙特边境口岸通行配额与前置仓拆拼箱效率约束。', 'Constrained by Oman–Saudi border quotas and forward deconsolidation throughput.'),
    p('维持基础拆箱与暂存节奏，待边境预约确认后再安排发运', 'Hold baseline devanning rates and dispatch only after border slots are confirmed'),
    p('优先拆拼核心 SKU 货物并匹配已获批的沙特跨境公路时窗', 'Prioritize devanning for critical SKUs and match approved Saudi border-crossing slots'),
    p('提前预留前置仓高周转泊位与多批次跨境转关配额以直供沙特与东非', 'Pre-reserve high-turn forward bays and multi-batch transit quotas for Saudi and East Africa supply')),
  persona('south', 'balanced',
    p('节点画像：华南制造与集货中枢，统筹中东非订单排产、核心 SKU 拆单以及深圳/香港出口港站运力衔接。', 'Node profile: South China manufacturing and consolidation hub coordinating MEA production allocation, critical SKU splitting and Shenzhen/HK export handoffs.'),
    p('核心客户已承诺交付订单与关键 SKU 必须优先保供，不得因常规补货被挤占。', 'Committed core customer orders and critical SKUs must be protected from routine replenishment crowding.'),
    p('只能对具备独立报关单证的订单执行拆单与分流发运。', 'Only orders with separate export documentation may be split and rerouted.'),
    p('冻结非关键常规补货，集中库存锁定已承诺核心订单', 'Freeze noncritical replenishment and ring-fence stock for committed core orders'),
    p('按单证拆分为核心急单与常规批次，优先将核心 SKU 推向可用港站', 'Split documented orders into priority and routine lots, dispatching critical SKUs first'),
    p('提前释放安全产能并同步对接盐田港湾外航次与香港中东全货机仓位', 'Release buffer output early and pre-allocate across Yantian outside-Gulf sailings and HK MEA freighters')),
  persona('sea-fast', 'balanced',
    p('节点画像：湾外改靠与好望角绕航承运商，负责评估红海及霍尔木兹战争险并在必要时切换至塞拉莱/富查伊拉或好望角航线。', 'Node profile: Outside-Gulf and Cape diversion carrier evaluating Red Sea and Hormuz war-risk cover and shifting mainline sailings accordingly.'),
    p('未取得有效战争险批单的航段严禁安排直航通过高风险水道。', 'Bar direct sailings through exposed waterways without valid war-risk insurance endorsements.'),
    p('受长约舱位配额、船队周转天数及战争险/燃油附加费条款约束。', 'Constrained by contract space allocations, fleet rotation days and war-risk/bunker surcharge terms.'),
    p('暂停高风险水道新订舱，核验现有保单并维持现行在途船期', 'Pause new bookings on exposed legs, verify insurance and hold active vessel schedules'),
    p('确认塞拉莱/富查伊拉改靠班次及德班港可用靠泊窗口', 'Confirm Salalah/Fujairah diversion loops and available Durban berth windows'),
    p('立即释放长约内首个合规替代舱位，保障中东非核心货柜准点开航', 'Release the first compliant alternate space under contract for priority MEA container loading')),
  persona('gulf-air', 'balanced',
    p('节点画像：中东非全货机承运商，负责香港至迪拜、利雅得及开罗核心航线全货机排班，在中东 FIR 受限时执行绕飞与备降调度。', 'Node profile: MEA freighter carrier operating HK–Dubai/Riyadh/Cairo maindeck services, executing airspace detours when Middle East FIRs tighten.'),
    p('严禁飞越受限空域 FIR，且不得突破机组法定执勤与适航上限。', 'Never overfly restricted FIRs or exceed crew duty and airworthiness limits.'),
    p('受货机载重平衡、特种货物适航规范及备降机场地面保障时隙约束。', 'Constrained by freighter payload limits, cargo eligibility and alternate airport handling slots.'),
    p('保留现有全货机航线运力，优先核验航路许可与备降机场油料保障', 'Hold baseline freighter capacity while verifying overflight permits and alternate fuel support'),
    p('为适航核心 SKU 安排已获批复的绕飞全货机班次并衔接迪拜/利雅得快提', 'Allocate cleared detour freighters to eligible critical SKUs with fast DXB/RUH handoff'),
    p('增开经许可的绕飞包机/加班货班并提前锁定两端货站备用起降时隙', 'Launch cleared detour extra-section freighters and lock alternate cargo terminal slots')),
]
