import { pair as p } from '../i18n'
import { entityTypeLabels } from '../services/simulationContext'
import type { AgentPersona, Localized, OntologyGraph, OntologyNode, ResolvedEvidenceRef } from '../types'
import { MIROFISH_NODE_TYPE_MAP, type MirofishGraphNode } from '../types/mirofish'
import { fir, hormuz, lanes, mandeb, sites, suez } from './demoScenario'
import {
  dubaiEvidenceFile,
  dubaiGraphFile,
  dubaiSnapshotFile,
  stripEvidencePrefix,
} from './mirofishDubaiDataset'

// ---------------------------------------------------------------------------
// 1. 节点英文名、国家映射、地理锚点与布局坐标
// ---------------------------------------------------------------------------

const countryEnMap: Record<string, string> = {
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

const nodeEnNames: Record<string, string> = {
  FAC_SZ: 'Shenzhen Supply Center',
  PORT_YTN: 'Yantian Port',
  PORT_HKG_AIR: 'Hong Kong Intl Airport',
  PORT_SZX_AIR: 'Shenzhen Baoan Airport',
  PORT_JEA: 'Jebel Ali Port',
  PORT_DXB_AIR: 'Dubai Intl Airport',
  PORT_FJR: 'Fujairah Port',
  PORT_SLL: 'Salalah Port',
  PORT_JED: 'Jeddah Islamic Port',
  HUB_DXB_JAFZA: 'Dubai JAFZA Hub',
  HUB_RUH_DC: 'Riyadh Regional Hub',
  WH_UAE_DXB: 'Dubai JAFZA Bonded Warehouse',
  WH_SA_RUH: 'Riyadh Duty-Paid Warehouse',
  WH_GCC_OMN: 'Salalah Forward Buffer Warehouse',
  WH_EG_CAI: 'Cairo Regional Warehouse',
  PROD_5G_RRU: '5G Outdoor RRU',
  PROD_BESS_MOD: 'BESS Battery Module',
  PROD_OPT_XCVR: '400G Optical Transceiver Kit',
  LSP_GLOBAL_COORD: 'MEA Multimodal Control Tower',
  LSP_SEA_MAIN: 'MEA & Red Sea Ocean Carrier',
  LSP_AIR_CARGO: 'Gulf Freighter Air Carrier',
  LSP_GCC_DIST: 'GCC Cross-Border Road Fleet',
  LSP_CN_EXP_CUS: 'South China Export Customs',
  LSP_UAE_IMP_CUS: 'UAE Import & Bonded Customs',
  LSP_JAFZA_YARD: 'JAFZA Yard & Terminal Ops',
  CP_HORMUZ: 'Strait of Hormuz',
  CP_MANDEB: 'Bab el-Mandeb',
  CP_SUEZ: 'Suez Canal',
  AIR_ME_FIR: 'Middle East FIR Airspace',
}

const nodeAnchors: Record<string, string[]> = {
  FAC_SZ: ['city:CNSNZ', 'city:CNGGZ'],
  PORT_YTN: ['port:CNYTN'],
  PORT_HKG_AIR: ['airport:HKG'],
  PORT_SZX_AIR: ['city:CNSNZ'],
  PORT_JEA: ['port:AEJEA'],
  PORT_DXB_AIR: ['airport:DXB'],
  PORT_FJR: ['port:AEFJR'],
  PORT_SLL: ['port:OMSLL'],
  PORT_JED: ['port:SAJED'],
  HUB_DXB_JAFZA: ['city:AEDXB'],
  HUB_RUH_DC: ['city:SARUH'],
  WH_UAE_DXB: ['city:AEDXB'],
  WH_SA_RUH: ['city:SARUH'],
  WH_GCC_OMN: ['port:OMSLL'],
  WH_EG_CAI: ['city:EGCAI', 'port:EGPSD'],
  PROD_5G_RRU: [],
  PROD_BESS_MOD: [],
  PROD_OPT_XCVR: [],
  LSP_GLOBAL_COORD: ['city:AEDXB', 'city:SARUH'],
  LSP_SEA_MAIN: ['port:CNYTN', 'port:AEJEA', 'port:SAJED'],
  LSP_AIR_CARGO: ['airport:HKG', 'airport:DXB'],
  LSP_GCC_DIST: ['port:AEFJR', 'port:OMSLL'],
  LSP_CN_EXP_CUS: ['city:CNSNZ'],
  LSP_UAE_IMP_CUS: ['city:AEDXB', 'port:AEFJR'],
  LSP_JAFZA_YARD: ['city:AEDXB'],
  CP_HORMUZ: [hormuz],
  CP_MANDEB: [mandeb],
  CP_SUEZ: [suez],
  AIR_ME_FIR: [fir],
}

const warehouseInventoryAnchors: Record<string, string> = {
  WH_UAE_DXB: 'city:AEDXB',
  WH_SA_RUH: 'city:SARUH',
  WH_EG_CAI: 'city:EGCAI',
}

// 逻辑列排布（与 Stage 2 3D 分层 / 俯视平面兼容）
const nodeGridCoords: Record<string, [number, number]> = {
  // Col 0: 供应中心 & 出口清关
  FAC_SZ: [0, 1.4],
  LSP_CN_EXP_CUS: [0, 3.3],
  // Col 1: 始发口岸
  PORT_YTN: [1, 0.5],
  PORT_HKG_AIR: [1, 2.0],
  PORT_SZX_AIR: [1, 3.4],
  // Col 2: 干线承运 & 控制塔
  LSP_SEA_MAIN: [2, 0.6],
  LSP_AIR_CARGO: [2, 2.0],
  LSP_GLOBAL_COORD: [2, 3.3],
  LSP_GCC_DIST: [2, 4.5],
  // Col 3: 咽喉 & 空域
  CP_HORMUZ: [3, 0.4],
  CP_MANDEB: [3, 1.6],
  CP_SUEZ: [3, 2.8],
  AIR_ME_FIR: [3, 4.0],
  // Col 4: 目的口岸 & 进口清关
  PORT_JEA: [4, 0.3],
  PORT_FJR: [4, 1.3],
  PORT_SLL: [4, 2.3],
  PORT_JED: [4, 3.3],
  PORT_DXB_AIR: [4, 4.3],
  LSP_UAE_IMP_CUS: [4, 5.2],
  // Col 5: 交付中心 & 场站
  HUB_DXB_JAFZA: [5, 1.0],
  HUB_RUH_DC: [5, 2.8],
  LSP_JAFZA_YARD: [5, 4.4],
  // Col 6: 仓库
  WH_UAE_DXB: [6, 0.6],
  WH_GCC_OMN: [6, 1.9],
  WH_SA_RUH: [6, 3.2],
  WH_EG_CAI: [6, 4.5],
  // Col 7: 产品 SKU
  PROD_5G_RRU: [7, 1.0],
  PROD_BESS_MOD: [7, 2.5],
  PROD_OPT_XCVR: [7, 4.0],
}

function nodeCountryLabel(node: MirofishGraphNode): Localized {
  const props = node.props as { country?: string; region?: string }
  const zh = props.country ?? props.region ?? '中东非'
  return p(zh, countryEnMap[zh] ?? zh)
}

function nodeConstraintLabel(node: MirofishGraphNode): Localized {
  const props = node.props as {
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

// ---------------------------------------------------------------------------
// 2. 投影 File B -> demoOntology (29 节点 + 6 类关系边)
// ---------------------------------------------------------------------------

const projectedNodes: OntologyNode[] = dubaiGraphFile.graph.nodes.map((node, index) => {
  const mapping = MIROFISH_NODE_TYPE_MAP[node.type]
  const [col, row] = nodeGridCoords[node.id] ?? [index % 7, Math.floor(index / 7)]
  const zhName = node.props.name
  const enName = nodeEnNames[node.id] ?? zhName

  return {
    id: node.id,
    type: mapping.studioType,
    rawType: node.type,
    name: p(zhName, enName),
    country: nodeCountryLabel(node),
    capability: p(node.summary, `${enName} (${mapping.englishClass})`),
    constraint: nodeConstraintLabel(node),
    summary: node.summary,
    props: node.props as unknown as Record<string, unknown>,
    isAgentEligible: mapping.isAgent,
    anchors: nodeAnchors[node.id] ?? [],
    inventoryAnchor: warehouseInventoryAnchors[node.id],
    position: [90 + col * 186, 54 + row * 98],
  }
})

const nodeLookup = new Map(projectedNodes.map(n => [n.id, n]))

const routeAnchors = lanes.map(lane => ({
  id: lane.id,
  anchors: new Set([
    sites[lane.origin],
    sites[lane.destination],
    ...Object.values(lane.modes).flatMap(mode => mode.paths.flatMap(path => path.anchors)),
  ]),
}))

export const demoOntology: OntologyGraph = {
  nodes: projectedNodes,
  edges: dubaiGraphFile.graph.edges.map(edge => {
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
  meta: dubaiGraphFile.meta,
  graphFingerprint: dubaiSnapshotFile.graph_fingerprint,
  evidencePackage: dubaiGraphFile.profile_evidence_package,
  fictionalDisclaimer: dubaiEvidenceFile.disclaimer,
}

// ---------------------------------------------------------------------------
// 3. 投影 File C + File A -> demoPersonas (14 个 Agent 人设)
// ---------------------------------------------------------------------------

interface PersonaActionTemplate {
  redLine: Localized
  constraint: Localized
  actions: [Localized, Localized, Localized]
}

const personaTemplates: Record<string, PersonaActionTemplate> = {
  FAC_SZ: {
    redLine: p('P1 无线与光传输核心客户交付不得被常规补货挤占。', 'Committed P1 RRU & optical orders must not be crowded out by routine replenishment.'),
    constraint: p('仅具备独立报关单证的订单可执行拆单与海转空分流。', 'Only orders with separate export filings may be split and rerouted.'),
    actions: [
      p('维持常规排产，暂停未确认航次的重箱发运', 'Hold routine production allocation and pause dispatch for unconfirmed sailings'),
      p('按 P1 优先级拆单，将急单推向盐田湾外航次与香港货机', 'Split P1 orders across Yantian outside-Gulf sailings and HKG freighters'),
      p('释放缓冲产能并全量切换高优 SKU 双口岸保供', 'Release buffer capacity and lock dual-port priority uplift for critical SKUs'),
    ],
  },
  HUB_DXB_JAFZA: {
    redLine: p('任何出库配额不得击穿海湾核心 SKU 安全库存红线。', 'No outbound allocation may breach Gulf critical SKU safety-stock floors.'),
    constraint: p('受 JAFZA 420 箱/周吞吐与自贸区保税核销窗口限制。', 'Constrained by 420 boxes/week JAFZA throughput and free-zone customs windows.'),
    actions: [
      p('冻结非核心配额，保留现有一线客户现货兑付', 'Freeze non-critical allocations and protect committed on-hand stock'),
      p('协调杰贝阿里与富查伊拉分批入库，优先保障 P1 交付', 'Coordinate staged intake from Jebel Ali and Fujairah for P1 orders'),
      p('激活 SW_GCC_DIRECT 并锁定空运快提直入自贸区', 'Activate SW_GCC_DIRECT and fast-track DXB airfreight intake'),
    ],
  },
  HUB_RUH_DC: {
    redLine: p('沙特核心工程节点交付窗口不得连续两周失约。', 'Core Saudi project delivery windows may not slip two consecutive weeks.'),
    constraint: p('受吉达港清关放行及阿曼—沙特边境转关配额限制。', 'Constrained by Jeddah customs clearance and Oman–Saudi border quotas.'),
    actions: [
      p('维持现有到货配给顺序，等待红海船期明朗', 'Hold current allocation order while monitoring Red Sea vessel schedules'),
      p('将 P1 订单向利雅得完税仓与塞拉莱直供通道分流', 'Shift P1 orders toward Riyadh stock and Salalah direct corridor'),
      p('全面启用 SW_SA_DIRECT 跨境走廊保障沙特现货供应', 'Activate full SW_SA_DIRECT cross-border corridor for Saudi supply'),
    ],
  },
  WH_UAE_DXB: {
    redLine: p('严禁在无确认替代补货前释放保税安全库存底线。', 'Never release bonded safety-stock floors without confirmed replacement inbound.'),
    constraint: p('周需求 185 箱，受自贸区月台与保税封签监管约束。', '185 boxes/week demand; constrained by free-zone docks and bonded seals.'),
    actions: [
      p('严格按安全库存分级配给，暂停常规渠道补货', 'Enforce strict safety-stock rationing and pause routine channel dispatch'),
      p('向富查伊拉申请分批短驳补库，优先补充 RRU 与光模块', 'Request staged Fujairah road replenishment for RRU and optical SKUs'),
      p('触发 SW_GCC_DIRECT 直供接收并开放应急保税库区', 'Trigger SW_GCC_DIRECT intake and open overflow bonded bays'),
    ],
  },
  WH_SA_RUH: {
    redLine: p('未完成沙特合规与清关放行的批次不得入库上架。', 'Lots lacking Saudi compliance and customs release may not be shelved.'),
    constraint: p('周需求 140 箱，含 BESS 带电模组需严格合规存储。', '140 boxes/week demand; BESS battery modules require DG compliance.'),
    actions: [
      p('维持常规出库控制，优先守住 RRU 与 BESS 安全库存', 'Hold routine dispatch and safeguard RRU & BESS safety floors'),
      p('协调利雅得交付中心向塞拉莱申请应急直供补货', 'Coordinate with Riyadh Hub for emergency Salalah direct replenishment'),
      p('执行 SW_SA_DIRECT 连续接驳以稳定沙特核心备货', 'Execute continuous SW_SA_DIRECT relays to stabilize Saudi buffers'),
    ],
  },
  WH_GCC_OMN: {
    redLine: p('缺乏阿曼—沙特跨境批文的车队不得北上发运。', 'Block northbound dispatches lacking Oman–Saudi transit permits.'),
    constraint: p('驻守湾外塞拉莱，周需求 95 箱，拆箱与转关能力有限。', 'Outside-Gulf Salalah buffer (95 boxes/week); limited devanning capacity.'),
    actions: [
      p('维持基础拆箱暂存节奏，优先保障本地与红海转运', 'Maintain baseline devanning and hold for confirmed border slots'),
      p('腾出前置缓冲库位承接海湾与红海改靠货柜', 'Open forward buffer bays for diverted Gulf and Red Sea containers'),
      p('全量运转湾外前置中转，支撑 SW_GCC_DIRECT 与 SW_SA_DIRECT', 'Run full forward-hub operations supporting SW_GCC_DIRECT & SW_SA_DIRECT'),
    ],
  },
  WH_EG_CAI: {
    redLine: p('400G 光模块库存跌破安全线 75 箱前必须冻结常规分拨。', 'Freeze routine dispatch before 400G optical stock breaches 75-box floor.'),
    constraint: p('周需求 80 箱，高度依赖吉达—苏伊士海运通道。', '80 boxes/week demand; heavily exposed to Jeddah–Suez maritime leg.'),
    actions: [
      p('保持观察并收紧非核心出库，延长现有缓冲周转天数', 'Maintain observer posture, tighten non-core dispatch and stretch buffer'),
      p('申请经迪拜全货机转运补充高优先级光模块缺口', 'Request DXB airfreight relay for critical optical module shortfalls'),
      p('协调吉达港优先支线泊位保障下一班苏伊士补货', 'Coordinate priority feeder berths at Jeddah for next Suez sailing'),
    ],
  },
  LSP_GLOBAL_COORD: {
    redLine: p('不得在未核验保险与清关状态的情况下强行切换主通道。', 'Never switch primary corridors without verified insurance and customs clearance.'),
    constraint: p('需在交期压缩与运费预算上限之间取得多方平衡。', 'Must balance lead-time recovery against emergency freight budget caps.'),
    actions: [
      p('维持基线监控，汇总各口岸延误与库存预警信号', 'Maintain baseline monitoring and aggregate port/inventory alerts'),
      p('按 SKU 优先级编排海转空与湾外改靠组合方案', 'Orchestrate sea-to-air and outside-Gulf diversion mix by SKU priority'),
      p('全面激活 SW_GCC_DIRECT 与 SW_SA_DIRECT 多式联运预案', 'Activate full SW_GCC_DIRECT and SW_SA_DIRECT multimodal playbooks'),
    ],
  },
  LSP_SEA_MAIN: {
    redLine: p('未取得有效战争险批单的航段严禁驶入霍尔木兹或曼德海峡。', 'Bar direct transits through Hormuz or Mandeb without valid war-risk cover.'),
    constraint: p('受远洋船期周转、战争险附加费与改靠泊位窗口约束。', 'Constrained by vessel rotation, war-risk surcharges and alternate berths.'),
    actions: [
      p('暂停高风险海峡新订舱，维持在途船舶锚地等待指令', 'Pause new bookings on exposed legs and hold vessels pending cover'),
      p('将新发及部分在途班次改靠富查伊拉与塞拉莱港', 'Divert new and selected in-transit sailings to Fujairah and Salalah'),
      p('释放湾外加密干线舱位并协同好望角绕航备选班期', 'Release surged outside-Gulf capacity and Cape diversion slots'),
    ],
  },
  LSP_AIR_CARGO: {
    redLine: p('严禁飞越受限空域 FIR，且带电模组须严格符合 DG 规范。', 'Never overfly restricted FIRs; BESS DG cargo must follow airworthiness rules.'),
    constraint: p('可用运力受空域绕飞折减（capacity_multiplier=0.72）。', 'Available capacity reduced by FIR detours (capacity_multiplier=0.72).'),
    actions: [
      p('维持现有获批班次，暂缓候补货班地面保障', 'Hold cleared baseline freighters and defer standby extra sections'),
      p('优先为 P1 非带电 RRU 与光模块锁定绕飞包机舱位', 'Prioritize cleared detour space for P1 non-DG RRU & optical kits'),
      p('加开夜间备用时刻货班并打通 DXB—JAFZA 快提通道', 'Add cleared night-slot freighters with fast DXB-to-JAFZA transfer'),
    ],
  },
  LSP_GCC_DIST: {
    redLine: p('未贴附完整 GCC 保税封签与转关单证的货柜禁止发车。', 'Never dispatch bonded trucks without intact GCC seals and transit permits.'),
    constraint: p('受重型集卡周转、富查伊拉短驳时窗与沙特边境配额限制。', 'Constrained by heavy-truck turns, Fujairah slots and Saudi border quotas.'),
    actions: [
      p('保持常规区域配送排班，仅承接已预约短驳任务', 'Maintain baseline regional distribution for pre-booked relays'),
      p('编组富查伊拉—迪拜 24h 循环短驳车队消化湾外卸船货', 'Deploy 24h Fujairah–Dubai shuttle loops for outside-Gulf discharge'),
      p('全量投入跨境车队同步支撑 SW_GCC_DIRECT 与 SW_SA_DIRECT', 'Commit full cross-border fleet to SW_GCC_DIRECT & SW_SA_DIRECT'),
    ],
  },
  LSP_CN_EXP_CUS: {
    redLine: p('电池类 DG 货物单证不齐备时严禁放行出区。', 'Block export release for DG battery cargo with incomplete filings.'),
    constraint: p('受盐田/香港/深圳三口岸截关时间与查验窗口限制。', 'Constrained by cutoff schedules and inspection windows across YTN/HKG/SZX.'),
    actions: [
      p('按常规申报队列处理，暂停未定船期改港重报', 'Process standard declaration queue; hold unconfirmed port-change filings'),
      p('为 P1 拆单货柜开辟快速出口申报与改港重签通道', 'Open fast export filing lanes for split P1 and rerouted containers'),
      p('三口岸协同联动，优先保障海转空急单当日放行', 'Coordinate YTN/HKG/SZX customs for same-day sea-to-air release'),
    ],
  },
  LSP_UAE_IMP_CUS: {
    redLine: p('跨酋长国保税短驳必须保持物理封签与电子关锁一致。', 'Cross-emirate bonded relays must maintain intact physical and e-seals.'),
    constraint: p('受 AEJEA 与 AEFJR 口岸查验队列与保税核销系统约束。', 'Constrained by AEJEA/AEFJR inspection queues and bonded clearance.'),
    actions: [
      p('按到港顺序办理常规清关，监控杰贝阿里查验积压', 'Clear imports in arrival order while monitoring Jebel Ali queues'),
      p('优先核销富查伊拉改靠货柜的 GCC 保税转关手续', 'Prioritize GCC bonded transit clearance for Fujairah diversions'),
      p('开通湾外转运与机场快提绿色核放通道', 'Activate green-lane bonded release for outside-Gulf and DXB air cargo'),
    ],
  },
  LSP_JAFZA_YARD: {
    redLine: p('场站堆存饱和度超限时禁止无预约集卡进场。', 'Bar unscheduled trucks when JAFZA yard density hits safety ceiling.'),
    constraint: p('受自贸区月台泊位与夜间拆装箱班组产能约束。', 'Constrained by free-zone dock bays and night devanning crew capacity.'),
    actions: [
      p('维持常规月台预约排班，优先处理已到场货柜', 'Maintain standard dock scheduling for arrived containers'),
      p('增设湾外短驳专用卸货月台，加速 P1 SKU 拆箱上架', 'Dedicate overflow docks for outside-Gulf relays and P1 devanning'),
      p('启动 24 小时连班作业消化集中到港与应急直供波峰', 'Run 24h shift operations to absorb bunched arrivals and surge relays'),
    ],
  },
}

const evidenceById = new Map(dubaiEvidenceFile.items.map(item => [item.evidence_id, item]))

export const demoPersonas: AgentPersona[] = dubaiSnapshotFile.profiles.map(profile => {
  const node = nodeLookup.get(profile.node_id)!
  const typeLabel = entityTypeLabels[node.type]
  const tpl = personaTemplates[profile.node_id]

  const resolvedEvidence: ResolvedEvidenceRef[] = profile.evidence_refs
    .map((ref, idx) => {
      const evId = stripEvidencePrefix(ref)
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
    snapshotId: dubaiSnapshotFile.snapshot_id,
    promptVersion: dubaiSnapshotFile.prompt_version,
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
