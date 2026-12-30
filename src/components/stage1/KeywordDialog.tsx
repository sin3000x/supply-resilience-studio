import { Fragment, useMemo, useState } from 'react'
import { Plus, Search, Trash2, X } from 'lucide-react'
import { signals, topics } from '../../contracts/predictions'
import { translator } from '../../i18n'
import { createId } from '../../id'
import {
  evaluate,
  resolveMatchedEvents,
  type MarketGroup,
  type SearchIndex,
  type Subscription,
} from '../../services/keywordFilter'
import { severity } from '../../services/scenarioCatalog'
import type { useSubscriptions } from '../../hooks/useSubscriptions'
import type { Language, RiskEvent } from '../../types'
import { Badge, Modal, Tabs, Toggle } from '../ui'
import './subscriptions.css'

function RuleExpression({ rule }: { rule: Subscription }) {
  return (
    <div className="sub-expr">
      {rule.groups.map((group, gi) => (
        <div key={gi} className="sub-expr-group">
          {gi > 0 && <span className="sub-op sub-op-and">且</span>}
          {group.map((word, wi) => (
            <Fragment key={word}>
              {wi > 0 && <span className="sub-op">或</span>}
              <span className="sub-term">{word}</span>
            </Fragment>
          ))}
        </div>
      ))}
      {rule.exclude.length > 0 && (
        <div className="sub-expr-group">
          <span className="sub-op sub-op-exclude">排除</span>
          {rule.exclude.map((word) => (
            <span key={word} className="sub-term sub-term-exclude">
              {word}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

const split = (value: string) =>
  value
    .split(/[,，、;；\n]+/)
    .map((w) => w.trim())
    .filter(Boolean)
function unique(words: string[]) {
  return [...new Map(words.map((w) => [w.toLowerCase(), w])).values()]
}
function Terms({
  label,
  words,
  change,
  remove,
}: {
  label: string
  words: string[]
  change: (words: string[]) => void
  remove?: () => void
}) {
  // The last item is the editable token, so preview and Save also see uncommitted text.
  const tokens = words.slice(0, -1)
  const input = words.at(-1) ?? ''
  function commit() {
    if (input.trim()) change([...unique([...tokens, ...split(input)]), ''])
  }
  return (
    <div className="sub-terms">
      <span>{label}</span>
      <div className="sub-input">
        {tokens.map((word, i) => (
          <button
            key={word}
            type="button"
            aria-label={'移除' + word}
            onClick={() => change(words.filter((_, j) => i !== j))}
          >
            {word}
            <X size={12} />
          </button>
        ))}
        <input
          aria-label={label}
          list="subscription-words"
          placeholder="输入关键词，回车添加"
          value={input}
          onChange={(e) => {
            const text = e.target.value
            if (/[,，、;；]/.test(text)) change([...unique([...tokens, ...split(text)]), ''])
            else change([...tokens, text])
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
            if (e.key === 'Backspace' && !input && tokens.length) change([...tokens.slice(0, -1), ''])
          }}
          onBlur={commit}
        />
      </div>
      {remove && (
        <button className="icon-button mini" aria-label="删除条件组" onClick={remove}>
          <X size={15} />
        </button>
      )}
    </div>
  )
}

export function KeywordDialog({
  subscriptions,
  close,
  index,
  result,
  events,
  markets = [],
  language,
  initialTab = 'rules',
  unavailable,
  partial,
  suggestions,
  t,
}: {
  subscriptions: ReturnType<typeof useSubscriptions>
  close: () => void
  index: SearchIndex
  result: ReturnType<typeof evaluate>
  events: RiskEvent[]
  markets?: MarketGroup[]
  language: Language
  initialTab?: 'rules' | 'unmatched' | 'unmatchedMarkets'
  unavailable: boolean
  partial: boolean
  suggestions: string[]
  t: ReturnType<typeof translator>
}) {
  const { rules, includeCritical, update, setIncludeCritical, reset, isModified, storageError } = subscriptions
  const [tab, setTab] = useState<'rules' | 'unmatched' | 'unmatchedMarkets'>(initialTab)
  const [unmatchedQuery, setUnmatchedQuery] = useState('')
  const [unmatchedMarketQuery, setUnmatchedMarketQuery] = useState('')
  const [draft, setDraft] = useState<Subscription>()
  const [deleting, setDeleting] = useState<string>()
  const { matchedEvents, unmatchedEvents, criticalFallbackCount } = useMemo(
    () => resolveMatchedEvents(events, result, includeCritical),
    [events, result, includeCritical],
  )
  const unmatchedMarkets = useMemo(
    () => markets.filter((group) => !result.markets.has(group.key)),
    [markets, result.markets],
  )
  const filteredUnmatched = useMemo(() => {
    const q = unmatchedQuery.trim().toLowerCase()
    if (!q) return unmatchedEvents
    return unmatchedEvents.filter(
      (event) =>
        event.title[language].toLowerCase().includes(q) ||
        event.summary[language].toLowerCase().includes(q) ||
        event.date.toLowerCase().includes(q),
    )
  }, [unmatchedEvents, unmatchedQuery, language])
  const filteredUnmatchedMarkets = useMemo(() => {
    const q = unmatchedMarketQuery.trim().toLowerCase()
    if (!q) return unmatchedMarkets
    return unmatchedMarkets.filter(
      (group) =>
        topics[group.topic].toLowerCase().includes(q) ||
        signals[group.signal].toLowerCase().includes(q) ||
        group.window.toLowerCase().includes(q) ||
        group.list.some((item) => item.title.toLowerCase().includes(q) || item.platform.toLowerCase().includes(q)),
    )
  }, [unmatchedMarkets, unmatchedMarketQuery])
  const edit = (rule: Subscription) => {
    setDeleting(undefined)
    setTab('rules')
    setDraft({ ...rule, groups: rule.groups.map((g) => [...g, '']), exclude: [...rule.exclude, ''] })
  }
  const enableRuleByName = (name: string) => {
    update(rules.map((r) => (r.name === name ? { ...r, enabled: true } : r)))
  }
  const clean = (g: string[]) => unique(g.flatMap(split))
  const preview = draft && {
    ...draft,
    name: draft.name.trim(),
    groups: draft.groups.map(clean),
    exclude: clean(draft.exclude),
  }
  const counts = preview && evaluate(index, [preview]).counts.get(preview.id)
  const duplicate =
    preview && rules.some((r) => r.id !== preview.id && r.name.toLowerCase() === preview.name.toLowerCase())
  const valid = preview && preview.name && !duplicate && preview.groups.every((g) => g.length)
  const editing = rules.some((r) => r.id === draft?.id)
  const status = storageError
    ? '浏览器存储不可用，修改仅在当前页面有效'
    : unavailable
      ? partial
        ? '行情获取失败，市场数量暂不可用'
        : '正在获取市场行情…'
      : partial
        ? '行情不完整，市场数量仅统计已获取的信号'
        : ''
  const marketCount = (n: number) => (unavailable ? '—' : n)
  return (
    <Modal
      title={draft ? (editing ? '编辑订阅' : '新建订阅') : t('watchlist')}
      close={close}
      t={t}
      className="subscription-modal"
    >
      {draft && preview && counts ? (
        <>
          <datalist id="subscription-words">
            {suggestions.map((word) => (
              <option key={word} value={word} />
            ))}
          </datalist>
          <label className="sub-name">
            订阅名称
            <input
              autoFocus
              value={draft.name}
              placeholder="例如，中东军事冲突"
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          {duplicate && <p role="alert">已有同名订阅，请更换名称。</p>}
          {draft.groups.map((group, i) => (
            <div key={i}>
              {i > 0 && <div className="sub-and">且</div>}
              <Terms
                label="包含任一"
                words={group}
                change={(words) =>
                  setDraft(
                    (prev) => prev && { ...prev, groups: prev.groups.map((g, j) => (i === j ? words : g)) },
                  )
                }
                remove={
                  draft.groups.length > 1
                    ? () => setDraft({ ...draft, groups: draft.groups.filter((_, j) => i !== j) })
                    : undefined
                }
              />
            </div>
          ))}
          <button
            className="text-button sub-add"
            onClick={() => setDraft({ ...draft, groups: [...draft.groups, ['']] })}
          >
            <Plus size={14} />
            添加条件组
          </button>
          <Terms
            label="排除任一"
            words={draft.exclude}
            change={(exclude) => setDraft({ ...draft, exclude })}
          />
          <div className="sub-actions">
            <label className="sub-toggle">
              <Toggle
                label="启用订阅"
                checked={draft.enabled}
                onChange={() => setDraft({ ...draft, enabled: !draft.enabled })}
              />
              <span>启用订阅</span>
            </label>
            {preview.groups.every((g) => g.length) && (
              <span className="sub-live-count" aria-live="polite">
                命中 {counts.events} 事件 · {marketCount(counts.markets)} 市场
              </span>
            )}
            <button className="button" onClick={() => setDraft(undefined)}>
              取消
            </button>
            <button
              className="button primary"
              disabled={!valid}
              onClick={() => {
                update(editing ? rules.map((r) => (r.id === preview.id ? preview : r)) : [preview, ...rules])
                setDraft(undefined)
              }}
            >
              保存订阅
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="sub-toolbar">
            <Tabs
              className="compact"
              value={tab}
              onChange={setTab}
              items={[
                {
                  id: 'rules',
                  label: `订阅规则 (${rules.filter((r) => r.enabled).length}/${rules.length})`,
                },
                {
                  id: 'unmatched',
                  label: `未命中事件 (${unmatchedEvents.length})`,
                },
                {
                  id: 'unmatchedMarkets',
                  label: unavailable ? '未命中市场' : `未命中市场 (${unmatchedMarkets.length})`,
                },
              ]}
            />
            <button
              className="button primary"
              onClick={() => edit({ id: createId(), name: '', enabled: true, groups: [[]], exclude: [] })}
            >
              <Plus size={15} />
              新建订阅
            </button>
          </div>
          {tab === 'rules' ? (
            <>
              <div className="sub-critical-row">
                <Toggle
                  label="默认纳入危急事件"
                  checked={includeCritical}
                  onChange={() => setIncludeCritical(!includeCritical)}
                />
                <div className="sub-critical-body">
                  <strong>默认纳入危急事件（评分 ≥85）</strong>
                  <span>未命中下方关键词的危急级负向事件也会自动进入监测流，避免遗漏高危突发信号</span>
                </div>
                {includeCritical && (
                  <Badge tone={criticalFallbackCount > 0 ? 'high' : 'good'}>
                    {criticalFallbackCount > 0 ? `兜底纳入 ${criticalFallbackCount} 条` : '已全部被规则命中'}
                  </Badge>
                )}
              </div>
              <div className="sub-row sub-header">
                <span>启用</span>
                <span>订阅与条件</span>
                <span>事件</span>
                <span>市场</span>
                <span />
              </div>
              {rules.map((rule) => {
                const stats = result.counts.get(rule.id)!
                return (
                  <div key={rule.id} className={`sub-row ${rule.enabled ? '' : 'is-disabled'}`}>
                    <Toggle
                      label={rule.name}
                      checked={rule.enabled}
                      onChange={() => update(rules.map((r) => (r === rule ? { ...r, enabled: !r.enabled } : r)))}
                    />
                    <div className="sub-rule-body">
                      <strong>{rule.name}</strong>
                      <RuleExpression rule={rule} />
                    </div>
                    <span>{stats.events}</span>
                    <span>{marketCount(stats.markets)}</span>
                    <div className="sub-row-actions">
                      {deleting === rule.id ? (
                        <>
                          <button className="text-button" onClick={() => setDeleting(undefined)}>
                            取消
                          </button>
                          <button
                            className="sub-delete"
                            onClick={() => {
                              update(rules.filter((r) => r !== rule))
                              setDeleting(undefined)
                            }}
                          >
                            确认删除
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className="text-button"
                            aria-label={'编辑' + rule.name}
                            onClick={() => edit(rule)}
                          >
                            编辑
                          </button>
                          <button
                            className="icon-button mini"
                            aria-label={'删除' + rule.name}
                            onClick={() => setDeleting(rule.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
              {!rules.length && <p className="sub-help">暂无订阅，所有事件均不会展示。</p>}
              <div className="sub-actions">
                <span>
                  {rules.some((r) => r.enabled) || includeCritical
                    ? `已命中 ${matchedEvents.length}/${events.length} 事件 · ${
                        unavailable ? '—' : `${result.markets.size}/${markets.length}`
                      } 市场`
                    : `未启用任何订阅，左侧将展示 0 条事件（共 ${events.length} 条未命中）`}
                </span>
                {isModified && (
                  <button
                    type="button"
                    className="text-button sub-reset"
                    onClick={() => {
                      setDeleting(undefined)
                      reset()
                    }}
                  >
                    恢复默认
                  </button>
                )}
                <button className="button primary" onClick={close}>
                  完成
                </button>
              </div>
            </>
          ) : tab === 'unmatched' ? (
            <>
              {unmatchedEvents.length > 5 && (
                <div className="sub-unmatched-search">
                  <Search size={14} />
                  <input
                    type="search"
                    value={unmatchedQuery}
                    onChange={(e) => setUnmatchedQuery(e.target.value)}
                    placeholder="搜索未命中事件的标题或摘要，辅助补充关键词…"
                    aria-label="搜索未命中事件"
                  />
                  {unmatchedQuery && (
                    <button
                      type="button"
                      className="icon-button mini"
                      aria-label="清空搜索"
                      onClick={() => setUnmatchedQuery('')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}
              {filteredUnmatched.length ? (
                <div className="sub-unmatched-list">
                  {filteredUnmatched.map((event) => {
                    const excluded = result.excludedEvents.get(event.id) ?? []
                    const disabled = result.disabledEvents.get(event.id) ?? []
                    const scoreTone = event.direction === 'positive' ? 'good' : severity(event.score)
                    return (
                      <article key={event.id} className="sub-unmatched-item">
                        <div className="sub-unmatched-head">
                          <strong>{event.title[language]}</strong>
                          <span className="sub-unmatched-meta">
                            <span className="tnum">{event.date.slice(0, 10)}</span>
                            <Badge tone={scoreTone}>{event.score}</Badge>
                          </span>
                        </div>
                        <p className="sub-unmatched-summary">{event.summary[language]}</p>
                        <div className="sub-unmatched-reasons">
                          {excluded.map((item) => (
                            <span key={`ex-${item.name}`} className="sub-reason-pill is-excluded">
                              被「{item.name}」排除：{item.words.join('、')}
                            </span>
                          ))}
                          {disabled.map((item) => (
                            <span key={`dis-${item.name}`} className="sub-reason-pill is-disabled-rule">
                              已停用规则「{item.name}」可命中（{item.words.join('、')}）
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => enableRuleByName(item.name)}
                              >
                                启用
                              </button>
                            </span>
                          ))}
                          {!excluded.length && !disabled.length && (
                            <span className="sub-reason-pill">无规则命中，可编辑现有规则或新建订阅补充关键词</span>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <p className="sub-help">
                  {unmatchedEvents.length
                    ? '没有匹配的未命中事件。'
                    : '当前启用的订阅规则已覆盖全部事件。'}
                </p>
              )}
              <div className="sub-actions">
                <span>
                  共 {unmatchedEvents.length}/{events.length} 条事件未被当前启用规则命中
                </span>
                <button type="button" className="button" onClick={() => setTab('rules')}>
                  返回规则调整
                </button>
                <button className="button primary" onClick={close}>
                  完成
                </button>
              </div>
            </>
          ) : (
            <>
              {unmatchedMarkets.length > 5 && (
                <div className="sub-unmatched-search">
                  <Search size={14} />
                  <input
                    type="search"
                    value={unmatchedMarketQuery}
                    onChange={(e) => setUnmatchedMarketQuery(e.target.value)}
                    placeholder="搜索未命中市场信号的主题、类型或合约标题…"
                    aria-label="搜索未命中市场信号"
                  />
                  {unmatchedMarketQuery && (
                    <button
                      type="button"
                      className="icon-button mini"
                      aria-label="清空搜索"
                      onClick={() => setUnmatchedMarketQuery('')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}
              {unavailable ? (
                <p className="sub-help">正在获取预测市场报价或行情暂不可用，请稍后查看。</p>
              ) : filteredUnmatchedMarkets.length ? (
                <div className="sub-unmatched-list">
                  {filteredUnmatchedMarkets.map((group) => {
                    const excluded = result.excludedMarkets.get(group.key) ?? []
                    const disabled = result.disabledMarkets.get(group.key) ?? []
                    const platforms = [...new Set(group.list.map((item) => item.platform))].join(' / ')
                    return (
                      <article key={group.key} className="sub-unmatched-item">
                        <div className="sub-unmatched-head">
                          <strong>
                            {topics[group.topic]} · {signals[group.signal]}
                          </strong>
                          <span className="sub-unmatched-meta">
                            {group.window && <span className="tnum">{group.window}</span>}
                            <Badge>{group.list.length} 份合约</Badge>
                          </span>
                        </div>
                        <p className="sub-unmatched-summary">
                          {platforms} · {group.list[0]?.title}
                        </p>
                        <div className="sub-unmatched-reasons">
                          {excluded.map((item) => (
                            <span key={`ex-${item.name}`} className="sub-reason-pill is-excluded">
                              被「{item.name}」排除：{item.words.join('、')}
                            </span>
                          ))}
                          {disabled.map((item) => (
                            <span key={`dis-${item.name}`} className="sub-reason-pill is-disabled-rule">
                              已停用规则「{item.name}」可命中（{item.words.join('、')}）
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => enableRuleByName(item.name)}
                              >
                                启用
                              </button>
                            </span>
                          ))}
                          {!excluded.length && !disabled.length && (
                            <span className="sub-reason-pill">
                              无规则命中，可在订阅中补充「{topics[group.topic]}」或「{signals[group.signal]}」等关键词
                            </span>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <p className="sub-help">
                  {unmatchedMarkets.length
                    ? '没有匹配的未命中市场信号。'
                    : '当前启用的订阅规则已覆盖全部已接入的预测市场信号。'}
                </p>
              )}
              <p className="sub-help">
                预测市场当前固定采集 Polymarket 与 Kalshi 的 10 类关键航道、空域与地缘能源主题合约，关键词订阅会在已采集信号中做实时过滤。
              </p>
              <div className="sub-actions">
                <span>
                  {unavailable
                    ? '市场信号加载中'
                    : `共 ${unmatchedMarkets.length}/${markets.length} 项市场信号未被当前启用规则命中`}
                </span>
                <button type="button" className="button" onClick={() => setTab('rules')}>
                  返回规则调整
                </button>
                <button className="button primary" onClick={close}>
                  完成
                </button>
              </div>
            </>
          )}
        </>
      )}
      {status && (
        <p className="sub-help" role="status">
          {status}
        </p>
      )}
    </Modal>
  )
}
