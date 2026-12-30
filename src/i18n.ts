import type { Language, Localized } from './types'
export const pair = (zh: string, en: string): Localized => ({zh, en})
const copy = {
  studio: ['供应链韧性推演中枢','Supply Resilience Studio'], stage1: ['风险感知','Risk Intelligence'], stage2: ['网络影响评估','Network Impact'], playground: ['预案沙盒','Playground'],
  eventsSelected: ['事件已选','selected'], adopted: ['方案已采纳','adopted'], select: ['选择','Select'], deselect: ['取消选择','Deselect'],
  light: ['浅色','Light'], dark: ['深色','Dark'], system: ['跟随系统','System'], theme: ['切换主题','Change theme'], language: ['切换语言','Change language'],
  live: ['风险监测','RISK MONITOR'], scenario: ['中东非供应链风险态势','MEA Supply Chain Risk Overview'], scenarioDescription: ['聚焦中东与非洲航运及航空走廊，聚合多源风险信号并映射受影响线路与传导链。','Aggregate Middle East & Africa risk signals, map exposed lanes, and trace propagation.'],
  scenarioWindow: ['回放窗口','Replay window'], riskSignals: ['关键风险事件','Key risk events'], sourceCoverage: ['信号源','Signal sources'],
  channels: ['信号频道','Signal channels'], allSignals: ['全部信号','All signals'], geopolitics: ['事件与新闻','Events & news'], maritime: ['海事与航道','Maritime & waterways'], policy: ['地缘与政策','Geopolitics & policy'], weather: ['气象与港口','Weather & port ops'], market: ['预测市场','Prediction markets'], demandSignal: ['市场需求','Market demand'],
  watchlist: ['关键词订阅','Keyword subscriptions'], keywordFilterEnabled: ['按订阅筛选', 'Filter by subscription'], sources: ['信号源配置','Signal source settings'], sourcesHelp: ['配置风险监测信号流中启用的信息源。','Choose which sources are active in the risk intelligence feed.'], active: ['已启用','active'], remove: ['移除','Remove'], add: ['添加','Add'], close: ['关闭','Close'],
  all: ['全部','All'], world: ['全球','World'], regional: ['区域','Regional'], trade: ['贸易','Trade'], shipping: ['航运','Shipping'], official: ['官方','Official'], sourceName: ['来源名称','Source name'], sourceUrl: ['RSS / API 地址','RSS / API URL'],
  situationMap: ['中东非态势地图','MEA Situation Map'], corridor: ['中东非主走廊','MEA Corridor'], mapRegion: ['中国—中东非主干航运与航空走廊','China–Middle East & Africa shipping & air corridors'], reset: ['重置地图','Reset map'], zoomIn: ['放大','Zoom in'], zoomOut: ['缩小','Zoom out'], pan: ['平移地图','Pan map'],
  critical: ['危急','Critical'], high: ['高风险','High'], guarded: ['警戒','Guarded'], chokepoint: ['关键咽喉','Chokepoint'], corridorLine: ['供应走廊','Supply corridor'], filtered: ['筛选结果','Filtered results'],
  eventTab: ['整合关键事件','Synthesized events'], ranking: ['区域风险排行','Regional risk ranking'], evidence: ['查看证据','View evidence'], laneImpact: ['受影响线路','Impacted lanes'], noEvents: ['当前筛选条件下没有事件。','No events match these filters.'], noLanes: ['当前没有受影响线路。','No impacted lanes.'],
  enterSimulation: ['进入网络影响评估','Run network impact analysis'], backToEvents: ['返回修改事件','Edit event inputs'], selectedInputs: ['事件输入','Event inputs'], noSelection: ['请选择事件以查看影响。','Select events to calculate impact.'],
  simulation: ['OASIS 社交模拟','OASIS Simulation'], ontology: ['知识图谱与本体','Ontology'], personas: ['节点人设','Node personas'], run: ['开始推演','Run simulation'], running: ['推演中','Simulating'], rounds: ['轮','rounds'], agents: ['智能体','agents'], ready: ['推演就绪','Simulation ready'], completed: ['已完成','Completed'],
  personasDirty: ['人设已变更，请重新推演。','Personas changed. Run the simulation to apply edits.'],
  inventory: ['库存 DOS','Inventory DOS'], safety: ['安全库存','Safety stock'], exposure: ['暴露度','Exposure'],
  impactReport: ['影响评估报告','Impact assessment'], impactSummary: ['推演摘要','Summary'], warehouseWater: ['仓网水位','Warehouse DOS'], atRisk: ['风险仓','At-risk warehouses'], fullReport: ['查看完整报告','View full report'], print: ['打印','Print'],
  routeLab: ['路径推演','Multimodal routes'], nodeLab: ['节点推演','Node & warehouse planning'], odLane: ['OD 线路','OD lane'], avoid: ['避让咽喉 / 空域','Avoid chokepoints / airspace'], objective: ['优化目标','Objective'], balanced: ['均衡推荐','Balanced'], fastest: ['时效优先','Fastest'], cheapest: ['成本优先','Lowest cost'],
  routeMap: ['多式联运路径对比','Multimodal route comparison'], baseline: ['基准线路','Baseline'], alternative: ['替代线路','Alternative'], adopt: ['采纳方案','Adopt route'], undoAdopt: ['撤销采纳','Undo adoption'], routeAdopted: ['已采纳','Adopted'], alternatives: ['备选方案','Route alternatives'], leadTime: ['时效变化','Lead time'], cost: ['成本倍率','Cost multiplier'], resilience: ['韧性评分','Resilience score'], estimated: ['事件快照 · evidence.json','Recent news snapshot · live API ready'],
  resilienceMap: ['仓网韧性地图','Network resilience map'], currentWarehouses: ['现有仓库','Existing warehouses'], candidate: ['候选节点','Candidate hubs'], whatIf: ['节点策略','What-if strategies'], beforeAfter: ['节点策略试算','Before / after'], delayReduction: ['平均延误减少','Avg. delay reduction'], stockout: ['缺货风险变化','Stockout risk change'], sla: ['履约 SLA','Service SLA'], roi: ['季度净 ROI','Net quarterly ROI'], payback: ['回收期','Payback'], export: ['导出试算数据（JSON）','Export simulation data (JSON)'], months: ['个月',' mo'], days: ['天','d'],
  copilotIntro: ['我可以结合当前事件、推演结果与已采纳方案，帮你分析风险和决策。','Ask about selected events, simulation outcomes, and adopted decisions.'], ask: ['输入问题或使用 @ 提及实体…','Ask a question or mention an @entity…'], send: ['发送','Send'], thinking: ['推理完成','Thinking complete'], context: ['当前上下文','Current context'], scenarioAssistant: ['供应链韧性助手','Resilience Copilot'],
  sea: ['海运','Ocean'], air: ['空运','Air'], rail: ['陆铁','Rail'], road: ['公路','Road'], 'sea-land': ['海陆联运','Sea–land'], 'sea-air': ['海空联运','Sea–air'], local: ['本地接驳','Local'], must: ['必经','Must'], main: ['主路径','Main'], shared: ['共用','Shared'], alt_only: ['仅备选','Alt only'],
  snapshot: ['参考数据','Reference data'], implemented: ['已执行','Executed'],
} as const
export type CopyKey = keyof typeof copy
export const translator = (language: Language) => (key: CopyKey) => copy[key][language === 'zh' ? 0 : 1]
export type Translator = ReturnType<typeof translator>
