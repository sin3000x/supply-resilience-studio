import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle, Bot, History, Loader2, MessageSquareText, RotateCcw, Send, Trash2,
} from 'lucide-react'
import { pair as p } from '../../i18n'
import { createId } from '../../id'
import {
  appendReportChatHistory,
  DEFAULT_INTERVIEW_TIMEOUT_SEC,
  findRegistryAgent,
  MIROFISH_AGENT_REGISTRY,
  mirofishAgentClient,
  type MirofishPlatform,
  type ReportChatToolCall,
  type ReportChatTurn,
  type SimulationInterviewResult,
} from '../../services/mirofishAgentApi'
import type { Language } from '../../types'
import { Badge } from '../ui'
import { SimpleMarkdown } from './SimpleMarkdown'

interface ReportChatUiMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  toolCalls?: ReportChatToolCall[]
  sources?: string[]
  error?: string
  failedPrompt?: string
}

const REPORT_PRESETS = [
  p('用一句话说明核心结论', 'Summarize the core conclusion in one sentence'),
  p('哪些仓库库存风险最高，优先保障哪类 SKU？', 'Which warehouses face the highest risk and which SKUs come first?'),
  p('富查伊拉与塞拉莱预案分别适用什么触发条件？', 'What triggers apply to the Fujairah and Salalah plans?'),
]

const INTERVIEW_PRESETS = [
  p('你最需要总部确认什么？', 'What do you need headquarters to confirm most?'),
  p('你的战略红线和否决条件是什么？', 'What are your red lines and veto conditions?'),
  p('当前情景下你建议执行什么预案动作？', 'What contingency action do you recommend right now?'),
]

export function ReportChatPanel({ lang }: { lang: Language }) {
  const [chatHistory, setChatHistory] = useState<ReportChatTurn[]>([])
  const [messages, setMessages] = useState<ReportChatUiMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, busy])

  const sendMessage = async (rawText: string, retryMessageId?: string) => {
    const text = rawText.trim()
    if (!text || busy) return

    const userMsgId = retryMessageId ?? createId()
    if (retryMessageId) {
      setMessages(prev =>
        prev.map(msg => (msg.id === retryMessageId ? { ...msg, error: undefined } : msg)),
      )
    } else {
      setInput('')
      setMessages(prev => [...prev, { id: userMsgId, role: 'user', content: text }])
    }

    setBusy(true)
    try {
      const data = await mirofishAgentClient.reportChat({
        message: text,
        chat_history: chatHistory,
      })
      const assistantText = data.response ?? ''
      setChatHistory(prev => appendReportChatHistory(prev, text, assistantText))
      setMessages(prev => [
        ...prev,
        {
          id: createId(),
          role: 'assistant',
          content: assistantText,
          toolCalls: data.tool_calls,
          sources: data.sources,
        },
      ])
    } catch (err) {
      const errorText = err instanceof Error && err.message ? err.message : p('请求失败', 'Request failed')[lang]
      setMessages(prev =>
        prev.map(msg =>
          msg.id === userMsgId ? { ...msg, error: errorText, failedPrompt: text } : msg,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const clearChat = () => {
    if (busy) return
    setChatHistory([])
    setMessages([])
  }

  return (
    <div className="oasis-live-panel">
      <div className="oasis-live-subhead">
        <div className="chip-row">
          <Badge tone="plain">
            <MessageSquareText size={12} />
            {p('多轮上下文', 'Multi-turn')[lang]} · {Math.floor(chatHistory.length / 2)}{' '}
            {p('轮', 'turns')[lang]}
          </Badge>
          <small className="muted">
            {p('回复支持 Markdown，会话历史由客户端维护', 'Markdown replies; history held client-side')[lang]}
          </small>
        </div>
        {messages.length > 0 && (
          <button type="button" className="text-button" disabled={busy} onClick={clearChat}>
            <Trash2 size={13} />
            {p('清空对话', 'Clear')[lang]}
          </button>
        )}
      </div>

      <div className="chip-row">
        {REPORT_PRESETS.map(preset => (
          <button
            key={preset.en}
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => void sendMessage(preset[lang])}
          >
            {preset[lang]}
          </button>
        ))}
      </div>

      <div className="report-chat-messages" ref={listRef}>
        {messages.length === 0 ? (
          <p className="muted report-chat-empty">
            {p(
              '向推演报告分析助手提问，支持多轮追问（如核心结论、关键风险仓位、预案触发条件）。',
              'Ask the Report Analysis Assistant for multi-turn analysis on conclusions, warehouse risks, and plan triggers.',
            )[lang]}
          </p>
        ) : (
          messages.map(msg => (
            <div key={msg.id} className={`report-chat-msg role-${msg.role}`}>
              <div className="report-chat-role">
                {msg.role === 'user'
                  ? p('提问', 'You')[lang]
                  : p('推演报告分析助手', 'Report Assistant')[lang]}
              </div>
              {msg.role === 'user' ? (
                <div className="report-chat-user-text">{msg.content}</div>
              ) : (
                <div className="report-chat-assistant-body">
                  <SimpleMarkdown content={msg.content} />
                  {((msg.toolCalls?.length ?? 0) > 0 || (msg.sources?.length ?? 0) > 0) && (
                    <div className="report-chat-meta">
                      {msg.toolCalls?.map((tc, idx) => (
                        <Badge key={`${msg.id}-tc-${idx}`} tone="plain">
                          <span className="code">{tc.name}</span>
                        </Badge>
                      ))}
                      {msg.sources?.map((src, idx) => (
                        <Badge key={`${msg.id}-src-${idx}`} tone="guarded">
                          <span className="code">{src}</span>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {msg.error && (
                <div className="oasis-live-error" role="alert">
                  <AlertTriangle size={14} />
                  <span>{msg.error}</span>
                  {msg.failedPrompt && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy}
                      onClick={() => void sendMessage(msg.failedPrompt!, msg.id)}
                    >
                      <RotateCcw size={13} />
                      {p('重试', 'Retry')[lang]}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
        {busy && (
          <div className="report-chat-loading" role="status">
            <Loader2 size={14} className="spin" />
            <span>
              {p(
                '正在分析推演报告（复杂检索可能耗时 3–17 秒）…',
                'Analyzing simulation report (may take 3–17s when retrieving)…',
              )[lang]}
            </span>
          </div>
        )}
      </div>

      <form
        className="oasis-interview-form"
        onSubmit={e => {
          e.preventDefault()
          void sendMessage(input)
        }}
      >
        <input
          type="text"
          value={input}
          disabled={busy}
          onChange={e => setInput(e.target.value)}
          placeholder={p('输入关于本次推演报告的问题…', 'Ask a question about this simulation report…')[lang]}
        />
        <button className="button primary" type="submit" disabled={busy || !input.trim()}>
          {busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
          {busy ? p('分析中…', 'Analyzing…')[lang] : p('发送', 'Send')[lang]}
        </button>
      </form>
    </div>
  )
}

interface InterviewFailedRequest {
  agentId: number
  platform: MirofishPlatform
  prompt: string
}

type InterviewUiMessage =
  | {
      id: string
      role: 'user'
      content: string
      agentLabel: string
      platform: MirofishPlatform
      error?: string
      failedRequest?: InterviewFailedRequest
    }
  | {
      id: string
      role: 'assistant'
      result: SimulationInterviewResult
    }

export function AgentInterviewPanel({
  lang,
  selectedAgentId,
  onSelectAgentId,
  unmatchedLocalId,
}: {
  lang: Language
  selectedAgentId: number
  onSelectAgentId: (id: number) => void
  unmatchedLocalId?: string | null
}) {
  const [platform, setPlatform] = useState<MirofishPlatform>('reddit')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<InterviewUiMessage[]>([])
  const [envAlive, setEnvAlive] = useState<boolean | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyItems, setHistoryItems] = useState<SimulationInterviewResult[]>([])
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    mirofishAgentClient
      .getEnvStatus(undefined, { signal: controller.signal })
      .then(data => setEnvAlive(Boolean(data?.env_alive)))
      .catch(() => {
        // Optional status probe; fail silently in UI.
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, busy])

  const runInterview = async (
    rawPrompt: string,
    retry?: { messageId: string; request: InterviewFailedRequest },
  ) => {
    const req: InterviewFailedRequest = retry
      ? retry.request
      : { agentId: selectedAgentId, platform, prompt: rawPrompt.trim() }
    if (!req.prompt || busy) return

    const agent = findRegistryAgent(req.agentId)
    const agentLabel = agent ? `#${agent.agent_id} ${agent.name[lang]}` : `#${req.agentId}`
    const userMsgId = retry?.messageId ?? createId()

    if (retry) {
      setMessages(prev =>
        prev.map(msg =>
          msg.id === retry.messageId && msg.role === 'user'
            ? { ...msg, error: undefined }
            : msg,
        ),
      )
    } else {
      setPrompt('')
      setMessages(prev => [
        ...prev,
        {
          id: userMsgId,
          role: 'user',
          content: req.prompt,
          agentLabel,
          platform: req.platform,
        },
      ])
    }

    setBusy(true)
    try {
      const res = await mirofishAgentClient.interviewAgent({
        agent_id: req.agentId,
        prompt: req.prompt,
        platform: req.platform,
        timeout: DEFAULT_INTERVIEW_TIMEOUT_SEC,
      })
      setMessages(prev => [...prev, { id: createId(), role: 'assistant', result: res }])
    } catch (err) {
      const errorText =
        err instanceof Error && err.message
          ? err.message
          : p('访谈请求失败', 'Interview request failed')[lang]
      setMessages(prev =>
        prev.map(msg =>
          msg.id === userMsgId && msg.role === 'user'
            ? { ...msg, error: errorText, failedRequest: req }
            : msg,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const clearMessages = () => {
    if (busy) return
    setMessages([])
  }

  const toggleHistory = async () => {
    const nextOpen = !historyOpen
    setHistoryOpen(nextOpen)
    if (!nextOpen) return
    setHistoryLoading(true)
    setHistoryError(null)
    try {
      const data = await mirofishAgentClient.getInterviewHistory({
        agent_id: selectedAgentId,
        platform,
        limit: 10,
      })
      setHistoryItems(data.history ?? [])
    } catch (err) {
      setHistoryError(
        err instanceof Error && err.message ? err.message : p('回访记录读取失败', 'Failed to load history')[lang],
      )
    } finally {
      setHistoryLoading(false)
    }
  }

  return (
    <div className="oasis-live-panel">
      <div className="oasis-live-subhead">
        <div className="chip-row">
          {envAlive !== null && (
            <Badge tone={envAlive ? 'good' : 'guarded'}>
              {envAlive
                ? p('在线互动', 'Live interaction')[lang]
                : p('存档回访', 'Archived replay')[lang]}
            </Badge>
          )}
          <small className="muted">
            {p('界面以对话流展示；每次请求仍为单轮无状态，不向后端传历史', 'Chat stream UI; each request remains stateless without history')[lang]}
          </small>
        </div>
        <div className="chip-row">
          {messages.length > 0 && (
            <button type="button" className="text-button" disabled={busy} onClick={clearMessages}>
              <Trash2 size={13} />
              {p('清空对话', 'Clear')[lang]}
            </button>
          )}
          <button type="button" className="text-button" onClick={() => void toggleHistory()}>
            <History size={13} />
            {historyOpen
              ? p('收起回访记录', 'Hide history')[lang]
              : p('回访记录', 'History')[lang]}
          </button>
        </div>
      </div>

      {unmatchedLocalId && (
        <div className="oasis-live-hint" role="status">
          <AlertTriangle size={14} />
          <span>
            {p(
              `本地人设「${unmatchedLocalId}」未与远端角色自动匹配，请在下方手动选择目标角色。`,
              `Local persona "${unmatchedLocalId}" did not match a remote agent automatically. Please select one below.`,
            )[lang]}
          </span>
        </div>
      )}

      <div className="oasis-interview-controls">
        <label className="oasis-control-field">
          <span>{p('访谈角色（0–25）', 'Agent (0–25)')[lang]}</span>
          <select
            aria-label={p('选择访谈 Agent', 'Select agent')[lang]}
            value={selectedAgentId}
            onChange={e => onSelectAgentId(Number(e.target.value))}
          >
            {MIROFISH_AGENT_REGISTRY.map(agent => (
              <option key={agent.agent_id} value={agent.agent_id}>
                #{agent.agent_id} {agent.name[lang]} · {agent.node_id}
              </option>
            ))}
          </select>
        </label>

        <label className="oasis-control-field">
          <span>{p('平台', 'Platform')[lang]}</span>
          <select
            aria-label={p('选择访谈平台', 'Select platform')[lang]}
            value={platform}
            onChange={e => setPlatform(e.target.value as MirofishPlatform)}
          >
            <option value="reddit">Reddit</option>
            <option value="twitter">Twitter</option>
          </select>
        </label>
      </div>

      <div className="chip-row">
        {INTERVIEW_PRESETS.map(preset => (
          <button
            key={preset.en}
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => void runInterview(preset[lang])}
          >
            {preset[lang]}
          </button>
        ))}
      </div>

      <div className="report-chat-messages" ref={listRef}>
        {messages.length === 0 ? (
          <p className="muted report-chat-empty">
            {p(
              '选择角色与平台后向远端供应链 Agent 提问，历次问答将保留在当前对话流中。',
              'Choose an agent and platform to ask questions; Q&A items stay in the conversation stream.',
            )[lang]}
          </p>
        ) : (
          messages.map(msg =>
            msg.role === 'user' ? (
              <div key={msg.id} className="report-chat-msg role-user">
                <div className="report-chat-role">
                  {p('提问', 'You')[lang]} → {msg.agentLabel} ({msg.platform})
                </div>
                <div className="report-chat-user-text">{msg.content}</div>
                {msg.error && (
                  <div className="oasis-live-error" role="alert">
                    <AlertTriangle size={14} />
                    <span>{msg.error}</span>
                    {msg.failedRequest && (
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          void runInterview(msg.failedRequest!.prompt, {
                            messageId: msg.id,
                            request: msg.failedRequest!,
                          })
                        }
                      >
                        <RotateCcw size={13} />
                        {p('重试', 'Retry')[lang]}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <InterviewResultCard key={msg.id} result={msg.result} lang={lang} />
            ),
          )
        )}
        {busy && (
          <div className="report-chat-loading" role="status">
            <Loader2 size={14} className="spin" />
            <span>{p('正在回访角色（约 4–5 秒）…', 'Querying agent (approx. 4–5s)…')[lang]}</span>
          </div>
        )}
      </div>

      <form
        className="oasis-interview-form"
        onSubmit={e => {
          e.preventDefault()
          void runInterview(prompt)
        }}
      >
        <input
          type="text"
          value={prompt}
          disabled={busy}
          onChange={e => setPrompt(e.target.value)}
          placeholder={p('向选中的远端供应链角色提问…', 'Ask the selected remote supply-chain agent…')[lang]}
        />
        <button className="button primary" type="submit" disabled={busy || !prompt.trim()}>
          {busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
          {busy ? p('访谈中…', 'Interviewing…')[lang] : p('发送', 'Send')[lang]}
        </button>
      </form>

      {historyOpen && (
        <div className="oasis-interview-history">
          <strong>
            <History size={13} /> {p('近期回访记录', 'Recent interview history')[lang]}
          </strong>
          {historyLoading && (
            <div className="report-chat-loading">
              <Loader2 size={13} className="spin" />
              <span>{p('读取中…', 'Loading…')[lang]}</span>
            </div>
          )}
          {historyError && (
            <div className="oasis-live-error" role="alert">
              <AlertTriangle size={14} />
              <span>{historyError}</span>
            </div>
          )}
          {!historyLoading && !historyError && historyItems.length === 0 && (
            <p className="muted">{p('暂无匹配的回访记录。', 'No matching interview records.')[lang]}</p>
          )}
          {!historyLoading &&
            historyItems.map((item, idx) => (
              <InterviewResultCard
                key={`${item.timestamp ?? 'hist'}-${idx}`}
                result={item}
                lang={lang}
                compact
              />
            ))}
        </div>
      )}
    </div>
  )
}

function InterviewResultCard({
  result,
  lang,
  compact = false,
}: {
  result: SimulationInterviewResult
  lang: Language
  compact?: boolean
}) {
  const hasNotice = Boolean(result.notice?.trim())
  const bodyText = hasNotice
    ? result.response_body || result.response
    : result.response || result.response_body

  return (
    <div className={`oasis-interview-result ${compact ? 'compact' : ''}`}>
      <div className="oasis-interview-meta">
        <div className="chip-row">
          <strong>
            <Bot size={14} />
            {result.agent_name} (#{result.agent_id})
          </strong>
          <Badge tone="plain">{result.platform}</Badge>
          {result.mode && (
            <Badge tone={result.mode === 'archived_replay' ? 'guarded' : 'good'}>
              {result.mode === 'archived_replay'
                ? p('存档回访', 'Archived replay')[lang]
                : result.mode}
            </Badge>
          )}
        </div>
        <div className="chip-row">
          {typeof result.source_action_count === 'number' && (
            <small className="muted">
              {p(`依据动作 ${result.source_action_count} 条`, `${result.source_action_count} source actions`)[lang]}
            </small>
          )}
          {result.timestamp && <small className="code muted">{result.timestamp}</small>}
        </div>
      </div>

      {compact && <div className="oasis-interview-q">Q: {result.prompt}</div>}

      {hasNotice && (
        <div className="oasis-interview-notice" role="note">
          <AlertTriangle size={14} />
          <span>{result.notice}</span>
        </div>
      )}

      <div className="oasis-interview-answer">
        <SimpleMarkdown content={bodyText} />
      </div>
    </div>
  )
}
