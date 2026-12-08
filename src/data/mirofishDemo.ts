import { pair as p } from '../i18n'
import { entityTypeLabels } from '../services/simulationContext'
import type { AgentPersona, OntologyGraph, OntologyNode, RelationType } from '../types'
import { fir, hormuz, lanes, mandeb, sites, suez } from './demoScenario'

const china = p('中国', 'China')
const uae = p('阿联酋', 'United Arab Emirates')
const oman = p('阿曼', 'Oman')
const saudi = p('沙特阿拉伯', 'Saudi Arabia')
const netherlands = p('荷兰', 'Netherlands')
const uk = p('英国', 'United Kingdom')
const regional = p('跨国航线', 'International corridor')

function entity(id: string, type: OntologyNode['type'], name: OntologyNode['name'], country: OntologyNode['country'],
  column: number, row: number, capability: OntologyNode['capability'], constraint: OntologyNode['constraint'],
  refs: string[], inventoryAnchor?: string): OntologyNode {
  return { id, type, name, country, capability, constraint, anchors: refs, inventoryAnchor, position: [110 + column * 202, 56 + row * 102] }
}

const nodes = [
  entity('east', 'supply', p('华东供应中心', 'East China supply'), china, 0, .1, p('调配备货与中欧班列货源', 'Allocates stock and Europe rail cargo'), p('需提前预约铁路班次', 'Rail departures require advance booking'), ['city:CNSHA', 'port:CNNSA']),
  entity('south', 'supply', p('华南制造与集货', 'South China consolidation'), china, 0, 1.35, p('统筹华南订单、核心 SKU 与运力采购', 'Coordinates orders, critical SKUs and capacity procurement'), p('核心客户已承诺交付不可顺延', 'Firm delivery commitments for core customers'), ['city:CNSNZ', 'city:CNGGZ']),
  entity('hk', 'supply', p('香港集拼中心', 'Hong Kong consolidation'), china, 0, 2.55, p('拼箱与空运集货', 'Consolidates LCL and air cargo'), p('跨境车队预约窗口', 'Cross-border trucking appointments'), ['city:HKHKG']),
  entity('cn-broker', 'clearance', p('华南出口报关行', 'South China customs'), china, 0, 3.75, p('出口申报和监管仓衔接', 'Export declarations and supervised storage handoff'), p('查验窗口与单证齐备', 'Inspection windows and complete filings'), ['city:CNSNZ']),
  entity('sz-warehouse', 'warehouse', p('深圳出口监管仓', 'Shenzhen export warehouse'), china, 1, 1.2, p('出口监管、装箱与预集货', 'Supervised export storage and pre-consolidation'), p('监管货须按申报批次出区', 'Supervised cargo leaves in declared batches'), ['city:CNSNZ']),
  entity('hk-warehouse', 'warehouse', p('香港出口监管仓', 'Hong Kong export warehouse'), china, 1, 2.5, p('航空货物安检和暂存', 'Air cargo screening and staging'), p('受截单与安检排班约束', 'Cutoff and screening schedules apply'), ['city:HKHKG']),
  entity('yantian', 'hub', p('盐田港', 'Yantian port'), china, 1, 0, p('欧线与海湾集装箱干线', 'Container services to Europe and the Gulf'), p('出口集港与船期窗口', 'Gate-in and vessel windows'), ['port:CNYTN']),
  entity('hk-airport', 'hub', p('香港国际机场', 'Hong Kong airport'), china, 1, 3.8, p('全货机与腹舱出运', 'Freighter and belly capacity'), p('配载与货站安检约束', 'Load planning and cargo screening'), ['airport:HKG']),
  entity('rail', 'carrier', p('中欧班列', 'China–Europe rail'), regional, 1, 5, p('欧洲内陆干线', 'Inland linehaul to Europe'), p('班次、边境与货品准入', 'Schedules, border and cargo eligibility'), ['city:PLWAW']),
  entity('sea-fast', 'carrier', p('欧线绕航船司', 'Europe diversion carrier'), regional, 2, .3, p('预留好望角绕航船期', 'Can reserve sailings via the Cape'), p('舱位与燃油附加费受长约约束', 'Capacity and bunker surcharges are contract-bound'), ['chokepoint:cape-of-good-hope']),
  entity('sea-watch', 'carrier', p('苏伊士观望船司', 'Suez standby carrier'), regional, 2, 1.5, p('等待保险确认并保留常规船期', 'Holds regular sailings pending insurance'), p('无战争险不得通过暴露水道', 'War-risk cover required in exposed waters'), []),
  entity('gulf-air', 'carrier', p('中东全货机航司', 'Gulf freighter carrier'), uae, 2, 2.7, p('可调整中东全货机接驳', 'Can reschedule Gulf feeder freighters'), p('避让航路、机组值勤与备降机场', 'Avoidance routes, crew duty and alternates'), []),
  entity('eu-air', 'carrier', p('欧线直飞腹舱航司', 'Europe direct belly cargo'), regional, 2, 3.9, p('符合货品条件时可转欧线直飞', 'Direct European services for eligible cargo'), p('只接收符合腹舱规格货物', 'Belly-size and cargo restrictions'), ['airport:AMS']),
  entity('road', 'carrier', p('湾区跨境车队', 'Gulf cross-border trucks'), regional, 2, 5.1, p('港到仓及阿联酋—沙特接驳', 'Port-to-warehouse and UAE–Saudi relays'), p('跨境合规、时窗与保税封签', 'Cross-border clearance, slots and bonded seals'), []),
  entity('suez', 'bottleneck', p('苏伊士运河', 'Suez Canal'), p('埃及', 'Egypt'), 3, .05, p('亚洲至地中海近程海路', 'Short sea passage to the Mediterranean'), p('受排队、保险与通行限制影响', 'Queueing, insurance and transit restrictions'), [suez]),
  entity('mandeb', 'bottleneck', p('曼德海峡', 'Bab el-Mandeb'), regional, 3, 1.12, p('印度洋至红海入口', 'Indian Ocean entrance to the Red Sea'), p('同船期安全与通行窗口约束', 'Security and transit windows constrain the same sailing'), [mandeb]),
  entity('hormuz', 'bottleneck', p('霍尔木兹海峡', 'Strait of Hormuz'), regional, 3, 2.18, p('阿拉伯湾海运入口', 'Ocean access to the Gulf'), p('入口受限时须改用湾外港', 'Restricted entry requires an outside-Gulf port'), [hormuz]),
  entity('fir', 'bottleneck', p('中东 FIR 空域', 'Middle East FIR'), regional, 3, 3.25, p('中东中转及过境航路', 'Gulf connections and overflight corridors'), p('空域许可与可用替代航路', 'Airspace clearances and available alternates'), [fir]),
  entity('fujairah', 'warehouse', p('富查伊拉缓冲仓', 'Fujairah buffer warehouse'), uae, 3, 4.4, p('湾外港卸货后短驳至迪拜', 'Short road relay into Dubai from outside the Gulf'), p('应急仓容与卡车时窗有限', 'Limited overflow slots and trucking windows'), ['port:AEFJR']),
  entity('salalah', 'warehouse', p('塞拉莱前置仓', 'Salalah forward warehouse'), oman, 3, 5.55, p('湾外卸货后接驳沙特', 'Receives outside-Gulf cargo for Saudi road relay'), p('跨境时窗和转关许可', 'Cross-border windows and transit permits'), ['port:OMSLL']),
  entity('rotterdam', 'hub', p('鹿特丹港', 'Rotterdam port'), netherlands, 4, 0, p('欧线海运卸港', 'European deep-sea gateway'), p('泊位和堆场受改航班次集中影响', 'Bunched sailings compete for berths and yard space'), ['port:NLRTM']),
  entity('ams', 'hub', p('阿姆斯特丹机场', 'Amsterdam airport'), netherlands, 4, 1.14, p('欧线航空进口与保税转运', 'European air imports and bonded transfers'), p('货站查验时窗有限', 'Limited cargo inspection windows'), ['airport:AMS']),
  entity('jebel', 'hub', p('杰贝阿里港', 'Jebel Ali port'), uae, 4, 2.25, p('迪拜海运至自贸区交接', 'Dubai maritime gateway into the free zone'), p('湾内航路及集卡预约', 'Gulf access and truck appointments'), ['port:AEJEA']),
  entity('dxb', 'hub', p('迪拜国际机场', 'Dubai airport'), uae, 4, 3.36, p('中东全货机接驳', 'Gulf freighter connections'), p('受中东空域及起降时窗限制', 'Regional airspace and slot restrictions'), ['airport:DXB']),
  entity('uae-broker', 'clearance', p('迪拜清关代理', 'Dubai transit broker'), uae, 4, 4.48, p('JAFZA 保税转关与湾外转运', 'JAFZA bonded transit and outside-Gulf transfers'), p('保税资质和封签完整', 'Bonded status and intact seals required'), ['city:AEDXB']),
  entity('sa-broker', 'clearance', p('沙特清关代理', 'Saudi customs broker'), saudi, 4, 5.6, p('公路口岸进口转为完税配送', 'Clears road imports for duty-paid distribution'), p('商品注册与边境预约', 'Product registration and border bookings'), ['port:SADMM']),
  entity('eu-broker', 'clearance', p('荷兰 AEO 清关', 'Dutch AEO clearance'), netherlands, 5, .05, p('鹿特丹及史基浦 AEO 申报与保税转关', 'AEO clearance and bonded transit at Rotterdam and Schiphol'), p('AEO 优先窗口须凭完整单证', 'AEO priority requires complete documents'), ['city:NLAMS']),
  entity('benelux', 'warehouse', p('荷兰保税联运仓', 'Dutch bonded warehouse'), netherlands, 5, 1.17, p('鹿特丹保税收货，联动阿姆斯特丹库存', 'Bonded Rotterdam intake serving Amsterdam stock'), p('进口状态变更前不能进入完税库存', 'Cannot enter duty-paid stock before customs release'), ['city:NLAMS'], 'city:NLAMS'),
  entity('jafza', 'warehouse', p('迪拜 JAFZA 保税仓', 'Dubai JAFZA bonded warehouse'), uae, 5, 2.35, p('湾区核心 SKU 补货与保税缓冲', 'Gulf critical SKU replenishment and bonded storage'), p('库容上限及安全库存底线', 'Storage capacity and a hard safety-stock floor'), ['city:AEDXB'], 'city:AEDXB'),
  entity('gulf', 'delivery', p('中东区域交付中心', 'Gulf delivery center'), uae, 5, 3.5, p('分配海湾核心客户承诺订单', 'Allocates stock to committed Gulf orders'), p('紧急运费授权与客户 SLA', 'Emergency spend authority and service commitments'), ['city:AEDXB']),
  entity('istanbul', 'warehouse', p('伊斯坦布尔完税仓', 'Istanbul duty-paid warehouse'), p('土耳其','Türkiye'), 5, 4.6, p('安纳托利亚与东地中海分拨', 'Anatolia and Eastern Mediterranean distribution'), p('再出口须重新申报', 'Re-exports require a new declaration'), ['city:TRIST'], 'city:TRIST'),
  entity('riyadh', 'warehouse', p('利雅得完税分拨仓', 'Riyadh duty-paid warehouse'), saudi, 5, 5.7, p('沙特境内末端分拨', 'Domestic distribution across Saudi Arabia'), p('仅收已完成进口申报货物', 'Receives released imports only'), ['city:SARUH'], 'city:SARUH'),
  entity('eu', 'delivery', p('欧洲交付中心', 'Europe delivery center'), netherlands, 6, .05, p('协调欧洲区域分拨与跨仓调拨', 'Coordinates Europe distribution and cross-warehouse transfers'), p('欧盟至英国需要单独申报', 'Separate UK import declaration required'), ['city:NLAMS']),
  entity('uk-broker', 'clearance', p('英国进口代理', 'UK import broker'), uk, 6, 1.2, p('英国进口与末端分拨申报', 'UK import and last-mile clearance'), p('申报税则和合规文件', 'Tariff codes and compliance documents'), ['port:GBFXT']),
  entity('london', 'warehouse', p('伦敦完税分拨仓', 'London duty-paid warehouse'), uk, 6, 2.35, p('英国产品分拨与退换货', 'UK distribution and returns'), p('跨海调拨须具备英国清关文件', 'Cross-Channel transfers require UK paperwork'), ['city:GBLON'], 'city:GBLON'),
  entity('warsaw', 'warehouse', p('华沙完税分拨仓', 'Warsaw duty-paid warehouse'), p('波兰','Poland'), 6, 3.5, p('中东欧分拨与班列接驳', 'Central and Eastern Europe distribution and rail intake'), p('追加批次受换装时窗限制', 'Extra batches depend on transshipment windows'), ['city:PLWAW'], 'city:PLWAW'),
  entity('mersin', 'warehouse', p('梅尔辛缓冲仓', 'Mersin buffer warehouse'), p('土耳其','Türkiye'), 6, 5.0, p('东地中海海陆接驳', 'Eastern Mediterranean sea–land relay'), p('转关与卡车容量', 'Transit clearance and truck capacity'), ['port:TRMER']),
]
const routeAnchors = lanes.map(lane => ({
  id: lane.id,
  anchors: new Set([sites[lane.origin], sites[lane.destination], ...Object.values(lane.modes).flatMap(mode => mode.paths.flatMap(path => path.anchors))]),
}))
const lookup = new Map(nodes.map(node => [node.id, node]))

const relationGroups: Record<RelationType, string[]> = {
  REPLENISHES: ['east:yantian','south:sz-warehouse','hk:hk-warehouse','sz-warehouse:yantian','hk-warehouse:hk-airport','yantian:rotterdam','yantian:jebel','hk-airport:dxb','hk-airport:ams','rotterdam:benelux','ams:benelux','jebel:jafza','dxb:jafza','benelux:eu','jafza:gulf','gulf:riyadh','eu:london','eu:warsaw'],
  TRANSFERS_TO: ['fujairah:jafza','salalah:riyadh','benelux:warsaw','benelux:london','mersin:istanbul'],
  OPERATES_ON: ['sea-fast:yantian','sea-fast:rotterdam','sea-watch:yantian','sea-watch:rotterdam','sea-watch:jebel','gulf-air:hk-airport','gulf-air:dxb','eu-air:ams','eu-air:hk-airport','road:fujairah','road:salalah','road:riyadh','rail:east','rail:warsaw'],
  CLEARS_AT: ['cn-broker:sz-warehouse','cn-broker:hk-warehouse','uae-broker:jafza','uae-broker:fujairah','sa-broker:riyadh','eu-broker:rotterdam','eu-broker:ams','uk-broker:london'],
  FALLBACK_FOR: ['fujairah:jebel','salalah:jebel','mersin:rotterdam','eu-air:gulf-air','rail:sea-watch','sea-fast:sea-watch'],
  EXPOSED_TO: ['sea-watch:suez','sea-watch:mandeb','sea-watch:hormuz','rotterdam:suez','rotterdam:mandeb','jebel:hormuz','gulf-air:fir','dxb:fir','ams:fir'],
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
    p('节点画像：华南主出口深水集装箱港，在欧线与海湾班期集中改港时承担出口集港与优先装船协调。', 'Node profile: South China deep-sea container gateway managing export gate-in and priority vessel loading during Europe and Gulf schedule shifts.'),
    p('无完整出口申报与已确认船期舱位不得放行进港。', 'Block gate-in without complete export filings and confirmed vessel space.'),
    p('受堆场密度、截关时间及干线泊位窗口约束。', 'Constrained by yard density, customs cutoffs and mainline berth windows.'),
    p('维持常规集港排班，暂停未确认航次的重箱进港', 'Maintain standard gate-in schedules and hold containers for unconfirmed sailings'),
    p('为核心 SKU 开设绿色集港通道并优先配载可用干线', 'Open priority gate-in lanes for critical SKUs and load confirmed mainline sailings'),
    p('提前释放外堆场预集箱位，优先保障好望角绕航及海湾替代航次装船', 'Release pre-staged yard slots early to prioritize Cape diversion and Gulf alternate loadings')),
  persona('rotterdam', 'conservative',
    p('节点画像：欧洲核心深水卸港，在绕航船期集中到港期间统筹泊位分配、堆场周转与保税转关衔接。', 'Node profile: Europe deep-sea discharge gateway coordinating berth slots, yard dwell and bonded transfers when diverted vessels bunch.'),
    p('单证未齐或未落实下游接驳的货柜不得占用核心泊位前排堆场。', 'Do not allocate prime quay-side yard slots to containers lacking clearance or onward pickup.'),
    p('泊位靠泊窗口与内陆驳船/铁路提箱能力受集中到港挤压。', 'Berth windows and barge/rail evacuation capacity tighten under bunched arrivals.'),
    p('按原靠泊顺序卸船，延误航次顺延至下一空闲泊位', 'Discharge in scheduled order and queue delayed vessels for the next open berth'),
    p('为 AEO 齐单核心批次开放优先卸船与快速提离通道', 'Provide priority discharge and fast-gate evacuation for cleared AEO critical lots'),
    p('动态腾挪保税堆场泊位并联动荷兰保税联运仓提前疏港', 'Reallocate bonded yard capacity and trigger early evacuation into the Dutch bonded hub')),
  persona('jebel', 'conservative',
    p('节点画像：迪拜核心海运门户港，负责湾内干线接卸与自贸区集卡交接；霍尔木兹受限时需配合湾外分流。', 'Node profile: Dubai maritime gateway handling Gulf mainline discharge and free-zone truck handoffs; coordinates outside-Gulf diversion when Hormuz is restricted.'),
    p('湾内航路未获通行与战争险确认前，不得强行靠泊高风险航次。', 'Bar high-risk Gulf calls until transit clearance and war-risk cover are confirmed.'),
    p('受湾内航道通行、码头泊位及自贸区集卡预约时窗约束。', 'Constrained by Gulf access, berth availability and free-zone truck appointment windows.'),
    p('保留湾内常规泊位计划，等待航道通行及保险状态明朗', 'Hold Gulf berth plans pending transit clearance and insurance confirmation'),
    p('将核心补货货柜优先匹配自贸区预约提箱窗口', 'Prioritize free-zone truck appointments for critical replenishment containers'),
    p('触发湾外分流预案，联动富查伊拉与塞拉莱接卸并转公路短驳', 'Trigger outside-Gulf diversion protocols with Fujairah and Salalah discharge relays')),
  persona('dxb', 'balanced',
    p('节点画像：中东核心航空货运枢纽，在区域 FIR 空域收紧时协调全货机起降时隙、货站安检与机坪转运。', 'Node profile: Middle East air cargo hub managing freighter slots, cargo screening and ramp transfers during regional FIR restrictions.'),
    p('未取得合规空域批复或超货站安检负荷的货班不得放行配载。', 'Do not clear flights without valid airspace permits or within screening capacity limits.'),
    p('受区域空域流控、夜间起降时刻及温控机坪作业时窗约束。', 'Constrained by regional airspace flow control, curfew slots and ramp handling windows.'),
    p('维持现有机坪转运排班，暂缓候补货班地面保障', 'Maintain baseline ramp schedules and defer ground handling for standby freighters'),
    p('为核心 SKU 绕飞全货机预留优先卸机与快速安检通道', 'Reserve priority ramp unloading and fast screening lanes for rerouted critical freighters'),
    p('锁定备用夜间起降时刻并打通迪拜 JAFZA 保税仓直提接驳', 'Lock alternate night slots and activate direct ramp-to-JAFZA bonded transfers')),
  persona('jafza', 'conservative',
    p('节点画像：迪拜 JAFZA 保税缓冲仓，承担海湾区域核心 SKU 保税存储与安全库存兜底，到货延误时按分级配给释放库存。', 'Node profile: Dubai JAFZA bonded warehouse safeguarding critical Gulf SKU buffers and rationing stock when inbound replenishments slip.'),
    p('任何跨区调拨都不得击穿核心 SKU 安全库存红线。', 'No outbound allocation may breach the critical SKU safety-stock floor.'),
    p('受保税库容上限、预约收货月台及自贸区出库批复约束。', 'Constrained by bonded storage capacity, receiving dock slots and free-zone release permits.'),
    p('冻结非核心分拨，划定安全库存专柜并仅保障现货配给', 'Ring-fence safety stock, freeze noncritical dispatch and ration on-hand inventory'),
    p('向富查伊拉缓冲仓申请分批公路补货，优先补充高周转 SKU', 'Request staged road replenishment from Fujairah buffer warehouse for fast-moving SKUs'),
    p('提前锁定湾外应急保税仓容与加密接驳月台，建立双通道补货', 'Reserve outside-Gulf overflow capacity and high-frequency receiving docks for dual-channel intake')),
  persona('benelux', 'balanced',
    p('节点画像：欧洲保税联运枢纽仓，承接鹿特丹港与史基浦机场保税入库，协调阿姆斯特丹、华沙及伦敦分拨补货。', 'Node profile: European bonded hub warehouse receiving Rotterdam and Schiphol intake to balance Amsterdam, Warsaw and London replenishment.'),
    p('未完成海关放行的保税库存严禁混入完税可售库存池。', 'Never release bonded inventory into duty-paid stock prior to customs clearance.'),
    p('受保税区仓容、分拣班次及跨区调拨单证齐备度约束。', 'Constrained by bonded bay capacity, sorting shifts and cross-border transfer paperwork.'),
    p('保留现有保税缓冲，暂停非紧急跨仓调拨以稳定荷兰本地库存', 'Hold bonded buffers and pause non-urgent cross-warehouse transfers to protect local stock'),
    p('优先接卸已清关核心批次，按客户交期向华沙与伦敦分批补货', 'Prioritize cleared critical lots and stage replenishment to Warsaw and London by due date'),
    p('启动航空与铁路混合入库分拣，提前向欧洲交付中心锁定缓冲配额', 'Activate air-rail intake sorting and pre-allocate buffer quotas to the Europe delivery center')),
  persona('fujairah', 'balanced',
    p('节点画像：位于霍尔木兹海峡外的阿联酋应急缓冲仓，海湾入口受限时承接湾外港卸货并组织迪拜方向保税短驳。', 'Node profile: Outside-Gulf UAE buffer warehouse receiving diverted cargo outside Hormuz for bonded road relays into Dubai.'),
    p('未贴附完整保税封签与转关单证的货物不得发运跨境短驳。', 'Do not dispatch bonded road relays without intact seals and complete transit paperwork.'),
    p('应急堆存仓容、重型集卡发车时窗及港区短驳周转受限。', 'Overflow storage capacity, heavy-truck dispatch slots and port-to-warehouse turnarounds are limited.'),
    p('保持常规中转仓容，仅接收已提前预约的湾外转运货柜', 'Maintain standard transit bays and accept pre-booked outside-Gulf relay containers only'),
    p('腾出应急保税库区，按批次编组发往迪拜 JAFZA 保税仓的短驳车队', 'Open overflow bonded bays and dispatch batched road relays to Dubai JAFZA'),
    p('全量启用湾外应急缓冲库容并锁定专属跨境车队循环接驳', 'Activate full overflow bonded capacity and lock dedicated cross-emirate shuttle fleets')),
  persona('salalah', 'balanced',
    p('节点画像：阿曼湾外前置缓冲仓，在红海或霍尔木兹扰动时承接海运改靠卸货，并组织至利雅得的跨境公路接驳。', 'Node profile: Outside-Gulf Oman forward warehouse receiving diverted ocean cargo and staging cross-border road relays into Riyadh.'),
    p('缺乏沙特商品合规文件与边境转关批文时禁止放行北上车队。', 'Block northbound road dispatches lacking Saudi product compliance and border transit permits.'),
    p('受阿曼—沙特边境口岸通行配额与前置仓拆拼箱效率约束。', 'Constrained by Oman–Saudi border quotas and forward deconsolidation throughput.'),
    p('维持基础拆箱与暂存节奏，待边境预约确认后再安排发运', 'Hold baseline devanning rates and dispatch only after border slots are confirmed'),
    p('优先拆拼核心 SKU 货物并匹配已获批的沙特跨境公路时窗', 'Prioritize devanning for critical SKUs and match approved Saudi border-crossing slots'),
    p('提前预留前置仓高周转泊位与多批次跨境转关配额以直供沙特', 'Pre-reserve high-turn forward bays and multi-batch transit quotas for direct Saudi supply')),
  persona('south', 'balanced',
    p('节点画像：华南制造与集货中枢，统筹订单排产、核心 SKU 拆单以及深圳/香港出口港站运力衔接。', 'Node profile: South China manufacturing and consolidation hub coordinating production allocation, critical SKU splitting and Shenzhen/HK export handoffs.'),
    p('核心客户已承诺交付订单与关键 SKU 必须优先保供，不得因常规补货被挤占。', 'Committed core customer orders and critical SKUs must be protected from routine replenishment crowding.'),
    p('只能对具备独立报关单证的订单执行拆单与分流发运。', 'Only orders with separate export documentation may be split and rerouted.'),
    p('冻结非关键常规补货，集中库存锁定已承诺核心订单', 'Freeze noncritical replenishment and ring-fence stock for committed core orders'),
    p('按单证拆分为核心急单与常规批次，优先将核心 SKU 推向可用港站', 'Split documented orders into priority and routine lots, dispatching critical SKUs first'),
    p('提前释放安全产能并同步对接盐田港绕航航次与香港全货机仓位', 'Release buffer output early and pre-allocate across Yantian diverted sailings and HK freighters')),
  persona('sea-fast', 'balanced',
    p('节点画像：欧线绕航承运商，负责评估红海战争险与安全局势并在必要时将干线班次切换至好望角绕航。', 'Node profile: Europe ocean diversion carrier evaluating Red Sea war-risk cover and shifting mainline sailings via the Cape of Good Hope.'),
    p('未取得有效战争险批单的航段严禁安排直航通过高风险水道。', 'Bar direct sailings through exposed waterways without valid war-risk insurance endorsements.'),
    p('受长约舱位配额、船队周转天数及燃油附加费条款约束。', 'Constrained by contract space allocations, fleet rotation days and bunker surcharge terms.'),
    p('暂停高风险水道新订舱，核验现有保单并维持现行在途船期', 'Pause new bookings on exposed legs, verify insurance and hold active vessel schedules'),
    p('确认好望角绕航固定周班及盐田—鹿特丹两端的可靠靠泊窗口', 'Confirm Cape diversion weekly loops and synchronized berth windows at Yantian and Rotterdam'),
    p('立即释放长约内首个合规好望角绕航舱位，保障核心货柜准点开航', 'Release the first compliant Cape diversion space under contract for priority container loading')),
  persona('gulf-air', 'balanced',
    p('节点画像：中东全货机承运商，负责香港至迪拜核心航线全货机排班，在中东 FIR 受限时执行绕飞与备降调度。', 'Node profile: Gulf freighter carrier operating HK–Dubai maindeck services, executing airspace detours and alternate routing when Middle East FIRs tighten.'),
    p('严禁飞越受限空域 FIR，且不得突破机组法定执勤与适航上限。', 'Never overfly restricted FIRs or exceed crew duty and airworthiness limits.'),
    p('受货机载重平衡、特种货物适航规范及备降机场地面保障时隙约束。', 'Constrained by freighter payload limits, cargo eligibility and alternate airport handling slots.'),
    p('保留现有全货机航线运力，优先核验航路许可与备降机场油料保障', 'Hold baseline freighter capacity while verifying overflight permits and alternate fuel support'),
    p('为适航核心 SKU 安排已获批复的绕飞全货机班次并衔接迪拜机场快提', 'Allocate cleared detour freighters to eligible critical SKUs with fast DXB airport handoff'),
    p('增开经许可的绕飞包机/加班货班并提前锁定两端货站备用起降时隙', 'Launch cleared detour extra-section freighters and lock alternate cargo terminal slots')),
  persona('eu-broker', 'balanced',
    p('节点画像：荷兰 AEO 资质清关节点，负责鹿特丹港与阿姆斯特丹史基浦机场的预申报、优先查验及保税转关放行。', 'Node profile: Dutch AEO clearance node managing pre-filing, priority inspection and bonded transit release at Rotterdam and Schiphol.'),
    p('申报单证或保税封签不完整时严禁放行转关或进入完税流通。', 'Block bonded transit or duty-paid release whenever filings or customs seals are incomplete.'),
    p('优先查验通道仅向具备完整 AEO 资质与预申报单证的批次开放。', 'Priority inspection lanes are restricted to complete, pre-filed AEO shipments.'),
    p('核对在途舱单与原产地单证，维持常规队列海关查验', 'Audit inbound manifests and origin documents under standard customs inspection queues'),
    p('为齐单 AEO 核心批次提前预约优先查验与快速放行窗口', 'Book priority inspection and fast-release windows for complete AEO critical batches'),
    p('启动在途预申报并锁定鹿特丹至荷兰保税联运仓的零等待保税转关通道', 'Trigger pre-arrival filings and lock zero-dwell bonded transit into the Dutch bonded warehouse')),
]

