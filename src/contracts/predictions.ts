export const topics = {
  hormuz: '霍尔木兹海峡',
  mandeb: '曼德海峡',
  suez: '苏伊士运河',
  malacca: '马六甲海峡',
  panama: '巴拿马运河',
  iran: '伊朗空域',
  saudi: '沙特空域',
  israel: '以色列空域',
  energy: '中东能源通道',
  ceasefire: '中东地缘停火',
}
export type Topic = keyof typeof topics
export const signals = {
  weekly: '周通行量',
  zero: '单日零通行',
  normal: '通行恢复正常',
  closure: '实质关闭',
  air: '空域关闭',
  attack: '胡塞袭船',
  blockade_end: '解除伊朗封锁',
  toll: '海峡通行收费',
  agreement: '海峡通行协议',
  kharg: '哈尔克岛失控',
  pipeline: '东西输油管遇袭',
  oil_high: '原油创新高',
  us_iran: '美伊停火维持',
  israel_iran: '以伊停火维持',
  saudi_houthi: '沙特-胡塞停火',
}
export type Signal = keyof typeof signals
export interface Quote {
  yesToken?: string
  platform: 'Polymarket' | 'Kalshi'
  id: string
  topic: Topic
  signal: Signal
  window: string
  condition: string
  title: string
  rule: string
  url: string
  bid: number | null
  ask: number | null
  volume: number | null
}
export interface PredictionFeed {
  fetchedAt: string
  quotes: Quote[]
  errors: string[]
}
export interface MarketSearchResult {
  id: string
  slug: string
  eventTitle: string
  question: string
  condition: string
  endDate: string
  bid: number | null
  ask: number | null
  volume24h: number | null
  url: string
}
export interface MarketSearchResponse {
  query: string
  fetchedAt: string
  items: MarketSearchResult[]
}
export type HistoryPoint = { time: number; value: number }
export interface MarketHistory {
  end: number
  points: HistoryPoint[]
}
