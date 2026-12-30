import type { MatchReason } from '../../services/keywordFilter'
import { MatchReasons } from './MatchReasons'
import type { usePredictionFeed } from '../../hooks/usePredictionFeed'
import type { MarketGroup } from '../../services/keywordFilter'
import { MarketHistoryChart, MiniTrend } from './MarketHistoryChart'
import { useMemo, useState, type FormEvent } from 'react'
import { RefreshCw, ChevronRight, HelpCircle, Search, X, Compass, ExternalLink } from 'lucide-react'
import {
  topics,
  signals,
  type MarketSearchResponse,
  type Quote,
  type Signal,
  type Topic,
} from '../../contracts/predictions'
import {
  matchTopic,
  midpoint,
  conditionLabel,
  previewQuotes,
  sameWeeklyCondition,
} from '../../services/predictions'
import { anchors, laneLabel } from '../../services/scenarioCatalog'
import type { AppState } from '../../types'
import { translator } from '../../i18n'
import { modeTitle } from '../../map/mode-labels'
import { Modal } from '../ui'
import './predictions.css'

type MarketDomain = 'all' | 'sea' | 'air' | 'macro'
type PlatformFilter = 'all' | 'both' | 'Polymarket' | 'Kalshi'

const AIR_TOPICS = new Set<Topic>(['iran', 'saudi', 'israel'])
const MACRO_TOPICS = new Set<Topic>(['energy', 'ceasefire'])
const EXPLORE_PRESETS = ['Taiwan blockade', 'port strike', 'tariff', 'crude oil', 'Iran war', 'Red Sea']

function topicDomain(topic: Topic): 'sea' | 'air' | 'macro' {
  if (AIR_TOPICS.has(topic)) return 'air'
  if (MACRO_TOPICS.has(topic)) return 'macro'
  return 'sea'
}
function earliestDateKey(g: { signal: Signal; window: string; list: Quote[] }) {
  if (g.signal === 'weekly') {
    const m = g.window.match(/(\d{4}-\d{2}-\d{2})/)
    return m ? m[1] : '9999-99-99'
  }
  const dates = g.list
    .map((q) => q.window.match(/(\d{4}-\d{2}-\d{2})/)?.[1])
    .filter((d): d is string => Boolean(d))
    .sort()
  return dates[0] ?? '9999-99-99'
}
function groupVolume(list: Quote[]) {
  return list.reduce((sum, q) => sum + (q.volume ?? 0), 0)
}

function pct(value: number | null) {
  return value === null ? '—' : Number((value * 100).toFixed(2)) + '%'
}
function sidePct(value: number | null, quote: Quote, side: 'bid' | 'ask') {
  if (value === null) return '—'
  if (midpoint(quote) === null && ((side === 'bid' && value <= 0) || (side === 'ask' && value >= 1)))
    return '—'
  return pct(value)
}
function isWideSpread(q: Quote) {
  return midpoint(q) !== null && q.ask! - q.bid! >= 0.1
}
function priceLabel(q: Quote) {
  const m = midpoint(q)
  if (m === null) return '—'
  return (isWideSpread(q) ? '≈' : '') + pct(m)
}
function priceTitle(q: Quote) {
  if (midpoint(q) === null) return '缺少有效买盘或卖盘，暂时无法估算概率'
  const spread = Number(((q.ask! - q.bid!) * 100).toFixed(1))
  return isWideSpread(q)
    ? `最高买价 ${pct(q.bid)} / 最低卖价 ${pct(q.ask)}（价差 ${spread} 个百分点），中点仅供参考`
    : `最高买价 ${pct(q.bid)} / 最低卖价 ${pct(q.ask)}`
}
function compactWindow(window: string) {
  const m = window.match(/^(\d{4})-(\d{2})-(\d{2})\s*[–-]\s*(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return window
  return `${m[2]}/${m[3]}–${m[5]}/${m[6]}`
}
function compactDeadline(list: Quote[]) {
  const dates = list
    .map((q) => q.window.match(/(\d{4})-(\d{2})-(\d{2})/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .sort((a, b) => a[0].localeCompare(b[0]))
  if (!dates.length) return '截止条件'
  const [, , month, day] = dates[0]
  return `最近截止 ${month}/${day}`
}
function compactTime(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toTimeString().slice(0, 5)
}
export function PredictionRail({
  reasons,
  showRuleName,
  subscriptionsEnabled = true,
  totalGroups,
  unmatchedCount = 0,
  onOpenWatchlist,
  state,
  focus,
  market,
  visible,
}: {
  state: AppState
  focus: (topic: Topic | null) => void
  market: ReturnType<typeof usePredictionFeed>
  reasons: Map<string, MatchReason[]>
  showRuleName?: boolean
  subscriptionsEnabled?: boolean
  totalGroups?: number
  unmatchedCount?: number
  onOpenWatchlist?: (tab: 'rules' | 'unmatched' | 'unmatchedMarkets') => void
  visible: MarketGroup[]
}) {
  const { feed, loading, error, refresh } = market
  const [detail, setDetail] = useState<string>()
  const [showHelp, setShowHelp] = useState(false)
  const [domain, setDomain] = useState<MarketDomain>('all')
  const [topicFilter, setTopicFilter] = useState<'all' | Topic>('all')
  const [signalFilter, setSignalFilter] = useState<'all' | Signal>('all')
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all')
  const [sortBy, setSortBy] = useState<'default' | 'volume' | 'deadline'>('default')
  const [exploreOpen, setExploreOpen] = useState(false)
  const [exploreQuery, setExploreQuery] = useState('')
  const [exploreLoading, setExploreLoading] = useState(false)
  const [exploreError, setExploreError] = useState(false)
  const [exploreData, setExploreData] = useState<MarketSearchResponse>()

  async function runExplore(term: string) {
    const q = term.trim()
    setExploreQuery(q)
    if (!q) {
      setExploreData(undefined)
      setExploreError(false)
      return
    }
    setExploreLoading(true)
    setExploreError(false)
    try {
      const res = await fetch('/api/prediction-markets/search?q=' + encodeURIComponent(q), {
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) throw new Error()
      const data: MarketSearchResponse = await res.json()
      setExploreData(data)
    } catch {
      setExploreError(true)
    } finally {
      setExploreLoading(false)
    }
  }

  const handleExploreSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    void runExplore(exploreQuery)
  }

  const groups = useMemo(
    () =>
      visible.map((g) => {
        const matched = matchTopic(g.topic, state.ontology, state.lanes, anchors)
        const platforms = new Set(g.list.map((q) => q.platform))
        return {
          ...g,
          domain: topicDomain(g.topic),
          platforms,
          earliestDate: earliestDateKey(g),
          totalVolume: groupVolume(g.list),
          previews: previewQuotes(g.list),
          ...matched,
        }
      }),
    [visible, state.ontology, state.lanes],
  )

  const domainCounts = useMemo(() => {
    let sea = 0
    let air = 0
    let macro = 0
    for (const g of groups) {
      if (g.domain === 'sea') sea++
      else if (g.domain === 'air') air++
      else macro++
    }
    return { all: groups.length, sea, air, macro }
  }, [groups])

  const domainScoped = useMemo(
    () => (domain === 'all' ? groups : groups.filter((g) => g.domain === domain)),
    [groups, domain],
  )

  const availableTopics = useMemo(() => {
    const counts = new Map<Topic, number>()
    for (const g of domainScoped) counts.set(g.topic, (counts.get(g.topic) ?? 0) + 1)
    return (Object.keys(topics) as Topic[])
      .filter((key) => counts.has(key))
      .map((key) => ({ id: key, label: topics[key], count: counts.get(key)! }))
  }, [domainScoped])

  const availableSignals = useMemo(() => {
    const counts = new Map<Signal, number>()
    for (const g of domainScoped) counts.set(g.signal, (counts.get(g.signal) ?? 0) + 1)
    return (Object.keys(signals) as Signal[])
      .filter((key) => counts.has(key))
      .map((key) => ({ id: key, label: signals[key], count: counts.get(key)! }))
  }, [domainScoped])

  const activeTopic =
    topicFilter !== 'all' && availableTopics.some((item) => item.id === topicFilter) ? topicFilter : 'all'
  const activeSignal =
    signalFilter !== 'all' && availableSignals.some((item) => item.id === signalFilter) ? signalFilter : 'all'

  const displayed = useMemo(() => {
    const list = domainScoped.filter((g) => {
      if (activeTopic !== 'all' && g.topic !== activeTopic) return false
      if (activeSignal !== 'all' && g.signal !== activeSignal) return false
      if (platformFilter === 'both' && g.platforms.size < 2) return false
      if ((platformFilter === 'Polymarket' || platformFilter === 'Kalshi') && !g.platforms.has(platformFilter))
        return false
      return true
    })
    if (sortBy === 'default') return list
    return [...list].sort((a, b) => {
      if (sortBy === 'volume') return b.totalVolume - a.totalVolume
      return a.earliestDate.localeCompare(b.earliestDate)
    })
  }, [domainScoped, activeTopic, activeSignal, platformFilter, sortBy])

  const hasActiveFilters =
    domain !== 'all' ||
    activeTopic !== 'all' ||
    activeSignal !== 'all' ||
    platformFilter !== 'all' ||
    sortBy !== 'default'

  const clearFilters = () => {
    setDomain('all')
    setTopicFilter('all')
    setSignalFilter('all')
    setPlatformFilter('all')
    setSortBy('default')
  }

  const selected = groups.find((g) => g.key === detail)
  const title = (g: (typeof groups)[number]) => topics[g.topic] + ' · ' + signals[g.signal]
  return (
    <>
      <div className="pm-status">
        <div className="pm-status-bar">
          <div className="pm-status-meta">
            <strong className="tnum">
              {feed
                ? displayed.length === groups.length
                  ? `${groups.length} 项信号`
                  : `${displayed.length}/${groups.length} 项信号`
                : '预测市场'}
            </strong>
            {feed && (
              <small title={new Date(feed.fetchedAt).toLocaleString('zh-CN') + ' 采集 · 约每分钟更新'}>
                {compactTime(feed.fetchedAt)} 更新
              </small>
            )}
          </div>
          <div className="pm-status-actions">
            <button
              type="button"
              className="rail-head-btn"
              onClick={() => setExploreOpen(true)}
              title="按任意英文关键词临时检索 Polymarket 活跃黑天鹅合约"
            >
              <Compass size={12} /> 探索
            </button>
            <button
              type="button"
              className={`rail-head-btn ${showHelp ? 'active' : ''}`}
              aria-expanded={showHelp}
              onClick={() => setShowHelp((v) => !v)}
              title="查看报价、采集范围与口径说明"
            >
              <HelpCircle size={12} /> 口径
            </button>
            <button type="button" className="rail-head-btn" disabled={loading} onClick={refresh}>
              <RefreshCw size={12} /> {loading ? '更新中' : '刷新'}
            </button>
          </div>
        </div>
        {showHelp && (
          <small className="pm-help-note">
            当前固定接入 Polymarket 与 Kalshi 的 10 类航道、空域与地缘能源主题合约，关键词订阅会在已采集信号中实时过滤；如需检索预设外突发事件，可点右上角「探索」。当前概率取
            Yes 买卖中点，≈ 表示价差较大；24h 变化按整点计算，pp 为百分点。
          </small>
        )}
      </div>

      {groups.length > 0 && (
        <>
          <div className="rail-channels pm-channels">
            <div className="rail-channel-tabs">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'sea', label: '海运' },
                  { id: 'air', label: '空域' },
                  { id: 'macro', label: '地缘能源' },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDomain(id)}
                  aria-pressed={domain === id}
                  className={`chip rail-channel-chip ${domain === id ? 'active' : ''}`}
                >
                  <span>{label}</span>
                  <small className="tnum">{domainCounts[id]}</small>
                </button>
              ))}
            </div>
            {hasActiveFilters && (
              <button type="button" className="text-button pm-reset-btn" onClick={clearFilters}>
                重置
              </button>
            )}
          </div>

          <div className="pm-filter-row" role="group" aria-label="预测市场多维筛选">
            <select
              aria-label="按节点筛选"
              value={activeTopic}
              onChange={(e) => setTopicFilter(e.target.value as 'all' | Topic)}
            >
              <option value="all">全部节点</option>
              {availableTopics.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} ({item.count})
                </option>
              ))}
            </select>
            <select
              aria-label="按信号类型筛选"
              value={activeSignal}
              onChange={(e) => setSignalFilter(e.target.value as 'all' | Signal)}
            >
              <option value="all">全部类型</option>
              {availableSignals.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} ({item.count})
                </option>
              ))}
            </select>
            <select
              aria-label="按平台筛选"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as PlatformFilter)}
            >
              <option value="all">全部平台</option>
              <option value="both">双平台对照</option>
              <option value="Polymarket">Polymarket</option>
              <option value="Kalshi">Kalshi</option>
            </select>
            <select
              aria-label="排序方式"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'default' | 'volume' | 'deadline')}
            >
              <option value="default">默认排序</option>
              <option value="volume">24h 量高</option>
              <option value="deadline">最近截止</option>
            </select>
          </div>
        </>
      )}

      <div className="rail-event-list pm-list">
        {loading && !feed && <p role="status">正在获取 Polymarket 与 Kalshi 报价…</p>}
        {error && <p role="alert">更新失败，{feed ? '保留上次数据。' : ''}请检查服务后重试。</p>}
        {!!feed?.errors.length && (
          <details className="pm-error">
            <summary>
              {feed.quotes.length ? '部分数据缺失' : '获取失败'} · {feed.errors.length} 项请求异常
            </summary>
            请检查网络和服务端代理。{feed.errors.join('、')}
          </details>
        )}
        {!!feed?.quotes.length && !groups.length && (
          <div className="pm-empty-box">
            <p>
              {subscriptionsEnabled
                ? `当前已采集 ${totalGroups ?? 0} 项市场信号，但均未命中启用的关键词订阅规则。`
                : '未启用任何关键词订阅，已隐藏全部预测市场信号。'}
            </p>
            {onOpenWatchlist && (
              <div className="pm-empty-actions">
                <button type="button" className="text-button" onClick={() => onOpenWatchlist('rules')}>
                  配置订阅
                </button>
                {unmatchedCount > 0 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => onOpenWatchlist('unmatchedMarkets')}
                  >
                    查看未命中 ({unmatchedCount})
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {groups.length > 0 && !displayed.length && (
          <div className="pm-empty-box">
            <p>当前筛选条件下没有匹配的预测市场信号。</p>
            <div className="pm-empty-actions">
              <button type="button" className="text-button" onClick={clearFilters}>
                清除筛选
              </button>
            </div>
          </div>
        )}
        {feed && !feed.errors.length && !feed.quotes.length && <p>当前未发现符合条件的开放合约。</p>}
        {displayed.map((g) => (
          <button
            className="pm-card"
            key={g.key}
            onMouseEnter={() => focus(g.topic)}
            onMouseLeave={() => focus(null)}
            onFocus={() => focus(g.topic)}
            onBlur={() => focus(null)}
            onClick={() => {
              focus(null)
              setDetail(g.key)
            }}
          >
            <div className="pm-card-head">
              <strong>{title(g)}</strong>
              <span className="pm-card-head-right">
                <span className="pm-window-badge" title={g.signal === 'weekly' ? g.window : '最近截止条件'}>
                  {g.signal === 'weekly' ? compactWindow(g.window) : compactDeadline(g.list)}
                </span>
                <ChevronRight size={14} className="pm-chevron" />
              </span>
            </div>
            {g.previews.length === 2 && !sameWeeklyCondition(g.previews[0], g.previews[1]) && (
              <small className="pm-different">
                {g.signal === 'weekly' ? '两平台条件不同' : '各平台独立结算'}
              </small>
            )}
            <div className="pm-lines">
              {g.previews.map((q) => (
                <div className="pm-line" key={q.platform + q.id}>
                  <div className="pm-contract">
                    <span className="pm-cond">{conditionLabel(q)}</span>
                    <small className="pm-platform" data-platform={q.platform}>
                      {q.platform}
                    </small>
                  </div>
                  <MiniTrend quote={q} />
                  <div className="pm-price">
                    <b title={priceTitle(q)}>{priceLabel(q)}</b>
                    {midpoint(q) === null && <small className="pm-warning">暂缺报价</small>}
                  </div>
                </div>
              ))}
            </div>
            <MatchReasons reasons={reasons.get(g.key)} showRuleName={showRuleName} />
            {(g.anchor || g.nodes.length > 0) && (
              <div className="pm-card-foot">
                <span className="pm-node-names">
                  节点 · {g.nodes.length ? g.nodes.map((n) => n.name.zh).join('、') : g.anchor!.name.zh}
                </span>
              </div>
            )}
          </button>
        ))}
      </div>
      {selected && (
        <Modal
          title={title(selected)}
          t={translator(state.language)}
          close={() => setDetail(undefined)}
          className="pm-modal"
        >
          <MarketHistoryChart key={selected.key} list={selected.list} defaults={selected.previews} />
          <div className="pm-links">
            <div className="pm-links-head">
              <div>
                <strong>图谱节点</strong> {selected.nodes.map((n) => n.name.zh).join('、') || '暂无精确匹配'}
              </div>
              {selected.rows.length === 0 && <span className="pm-links-empty">关联线路 · 0 条</span>}
            </div>
            {selected.rows.length > 0 && (
              <details>
                <summary>关联线路 · {selected.rows.length} 条</summary>
                <div className="pm-lane-grid">
                  {selected.rows.map((l) => (
                    <div key={l.id} className="pm-lane-item">
                      <span>{laneLabel(l.id, state.language, state.lanes)}</span>
                      <small>
                        {l.label === '多种路径'
                          ? l.entries
                              .map((e) => modeTitle(e.mode, state.language) + ' · ' + e.label)
                              .join(' / ')
                          : l.entries.map((e) => modeTitle(e.mode, state.language)).join('、') +
                            ' · ' +
                            l.label}
                      </small>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
          <p>
            {selected.signal === 'weekly'
              ? `${selected.window} 累计通行次数（共 ${selected.list.length} 份合约）。整数次数统一为最低通行次数，优先展示同一来源、同一周、同一阈值的双边报价。`
              : `按平台列出各截止条件（共 ${selected.list.length} 份合约）。`}
            各平台独立结算，点击合约查看规则。24 小时量按平台原值展示。
          </p>
          <div className="pm-table">
            <div className="pm-row pm-row-head">
              <b>平台 / 条件</b>
              <b>买价</b>
              <b>卖价</b>
              <b>中点</b>
              <b>24h 量</b>
            </div>
            {selected.list.map((q) => (
              <details key={q.platform + q.id}>
                <summary className="pm-row">
                  <span className="pm-row-label">
                    <ChevronRight size={13} className="pm-row-caret" />
                    <span>
                      {q.platform} · {conditionLabel(q)}
                      {midpoint(q) === null && <small className="pm-warning"> 暂缺报价</small>}
                    </span>
                  </span>
                  <span>{sidePct(q.bid, q, 'bid')}</span>
                  <span>{sidePct(q.ask, q, 'ask')}</span>
                  <b title={priceTitle(q)}>{priceLabel(q)}</b>
                  <span>{q.volume?.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) ?? '—'}</span>
                </summary>
                <article>
                  <a href={q.url} target="_blank" rel="noreferrer">
                    {q.title} ↗
                  </a>
                  <p>{q.rule}</p>
                </article>
              </details>
            ))}
          </div>
        </Modal>
      )}
      {exploreOpen && (
        <Modal
          title="探索 Polymarket 突发黑天鹅合约"
          t={translator(state.language)}
          close={() => setExploreOpen(false)}
          className="pm-modal pm-explore-modal"
        >
          <p className="pm-explore-note">
            按英文关键词临时检索 Polymarket 当前活跃合约（按 24h 成交量排序，最多返回 15
            项）。探索结果仅作突发黑天鹅参考，不自动绑定航线或写入主监测流。
          </p>
          <form className="pm-explore-form" onSubmit={handleExploreSubmit}>
            <div className="rail-search-box pm-explore-input">
              <Search size={14} />
              <input
                type="search"
                autoFocus
                value={exploreQuery}
                onChange={(e) => setExploreQuery(e.target.value)}
                placeholder="输入英文关键词，如 Taiwan blockade、tariff、port strike…"
                aria-label="探索 Polymarket 关键词"
              />
              {exploreQuery && (
                <button
                  type="button"
                  className="rail-search-clear"
                  onClick={() => {
                    setExploreQuery('')
                    setExploreData(undefined)
                    setExploreError(false)
                  }}
                  aria-label="清除搜索"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <button type="submit" className="button primary" disabled={exploreLoading || !exploreQuery.trim()}>
              {exploreLoading ? '检索中…' : '检索'}
            </button>
          </form>
          <div className="pm-explore-presets">
            <span>常用词：</span>
            {EXPLORE_PRESETS.map((term) => (
              <button
                key={term}
                type="button"
                className="chip"
                onClick={() => void runExplore(term)}
              >
                {term}
              </button>
            ))}
          </div>
          {exploreError && <p role="alert">检索失败，请检查网络或代理后重试。</p>}
          {exploreData && !exploreLoading && (
            exploreData.items.length ? (
              <div className="pm-explore-list">
                {exploreData.items.map((item) => {
                  const mid =
                    item.bid !== null &&
                    item.ask !== null &&
                    item.bid > 0 &&
                    item.ask < 1 &&
                    item.bid <= item.ask
                      ? (item.bid + item.ask) / 2
                      : null
                  return (
                    <a
                      key={item.id}
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="pm-explore-item"
                    >
                      <div className="pm-explore-item-main">
                        <strong>
                          {item.eventTitle} <ExternalLink size={12} />
                        </strong>
                        <small>
                          {item.question}
                          {item.endDate ? ` · 截止 ${item.endDate}` : ''}
                        </small>
                      </div>
                      <div className="pm-explore-item-metrics tnum">
                        <b>{mid === null ? '—' : pct(mid)}</b>
                        <small>
                          24h 量 {item.volume24h?.toLocaleString('zh-CN', { maximumFractionDigits: 0 }) ?? '—'}
                        </small>
                      </div>
                    </a>
                  )
                })}
              </div>
            ) : (
              <p className="pm-explore-empty">未找到与「{exploreData.query}」相关的活跃合约。</p>
            )
          )}
        </Modal>
      )}
    </>
  )
}
