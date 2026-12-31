import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownRight,
  ArrowRight,
  AtSign,
  BrainCircuit,
  ChevronDown,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { planNetwork, presets } from '../domain/meaPlanning'
import { multimodalDataService } from '../services/multimodalDataService'
import { getRouteParamOverrides } from '../services/routeParams'
import { currentRouteQuery, sameParams, decisionSignature, planLabel, routeTitle } from '../services/routeDecisions'
import { buildCompareModel, formatCostMultiplier, formatDeltaDays } from '../map/compare-model'
import { deriveRiskSelection } from '../services/riskSelection'
import {
  activeBranch,
  formatDelay,
  inventoryLabels,
  likelihoodLabels,
  pressureLabels,
  simulationTracks,
} from '../services/simulationContext'
import { pair, translator } from '../i18n'
import { createId } from '../id'
import type { AppState, CopilotAction, CopilotMessage, Localized, Stage } from '../types'
import { Badge } from './ui'

const prompts: Record<Stage | 'routes' | 'nodes' | 'atlas', { intent: string; label: Localized }[]> = {
  1: [
    { intent: 'risks', label: pair('总结核心风险', 'Summarize critical risks') },
    { intent: 'lanes', label: pair('哪些线路受影响？', 'Which lanes are exposed?') },
    { intent: 'select', label: pair('勾选三项核心事件', 'Select three key events') },
  ],
  2: [
    { intent: 'branch', label: pair('解释当前分支', 'Explain the selected branch') },
    { intent: 'inventory', label: pair('哪些仓库存告急？', 'Which warehouses are at risk?') },
    { intent: 'run', label: pair('重新运行推演', 'Re-run the simulation') },
  ],
  routes: [
    { intent: 'routes', label: pair('哪条替代路线最快？', 'Find the fastest alternative') },
    { intent: 'lanes', label: pair('哪些线路受影响？', 'Which lanes are exposed?') },
    { intent: 'selection', label: pair('查看已采纳线路', 'Show adopted routes') },
  ],
  nodes: [
    { intent: 'inventory', label: pair('哪些仓库需要关注？', 'Which warehouses are at risk?') },
    { intent: 'nodes', label: pair('当前仓网能承接多少需求？', 'Evaluate the Salalah hub') },
    { intent: 'selection', label: pair('查看当前选择', 'Show active strategies') },
  ],
  atlas: [
    { intent: 'lanes', label: pair('查受影响线路', 'Show affected lanes') },
    { intent: 'risks', label: pair('总结核心风险', 'Summarize critical risks') },
  ],
}
export async function buildCopilotReply(
  state: AppState,
  question: string,
  intent?: string,
): Promise<CopilotMessage> {
  const lang = state.language
  const { selectedEvents: selected, laneIds: impacted } = deriveRiskSelection(state.events, state.selectedEventIds)
  const branch = activeBranch(state.simulation, state.branchId)
  const mentioned = question.match(/@([\w:-]+)/g)?.map((match) => match.slice(1)) ?? []
  const mentionedLane = mentioned.find((id) => state.lanes.some((lane) => lane.id === id))
  const mentionedEvent = state.events.find((event) => mentioned.includes(event.id))
  const lane = mentionedLane ?? state.laneId
  const action = (id: string, label: Localized, act: CopilotAction) => ({
    id,
    label: label[lang],
    action: act,
  })
  const next = (target: Stage | 'playground') =>
    target === 'playground'
      ? action('playground', pair('打开预案沙盒', 'Open Playground'), { type: 'playground' })
      : action(
          'stage' + target,
          pair('打开网络影响评估', 'Open impact simulation'),
          { type: 'stage', stage: target },
        )
  const run = action('run', pair('重新推演', 'Run simulation'), { type: 'run' })
  const select = action('select', pair('勾选三项核心事件', 'Select three key events'), {
    type: 'events',
    ids: state.events.slice(0, 3).map((event) => event.id),
  })
  const chosen = state.meaHubs ?? presets[2].ids
  const trial = planNetwork(chosen)
  const topic =
    intent ??
    (/重跑|重新|rerun|re-run|run simulation/.test(question.toLowerCase())
      ? 'run'
      : /勾选|选中|select/.test(question.toLowerCase()) && /事件|event/.test(question.toLowerCase())
        ? 'select'
        : /采纳方案|brief|summary of dec|adopted|已采纳/.test(question.toLowerCase())
          ? 'selection'
          : /库存|缺货|inventory|stock|warehouse/.test(question.toLowerCase()) &&
              !/塞拉莱|salalah/.test(question.toLowerCase())
            ? 'inventory'
            : /节点|仓网|承接|选仓|node/.test(question.toLowerCase())
              ? 'nodes'
              : /线路|lanes|expos/.test(question.toLowerCase()) && state.stage === 1
                ? 'lanes'
                : /线路|运价|route|lane|detour|绕行/.test(question.toLowerCase()) || mentionedLane
                  ? 'routes'
                  : /分支|延误|概率|delay|branch|probability/.test(question.toLowerCase())
                    ? 'branch'
                    : /风险|新闻|事件|risk|news|event/.test(question.toLowerCase()) || mentionedEvent
                      ? 'risks'
                      : 'context')
  const query = currentRouteQuery(state, lane)
  const comparison =
    topic === 'routes' && query.modes.length ? await multimodalDataService.compare(query) : undefined
  const candidates = comparison ? buildCompareModel(comparison).disruptedRoutes : []
  const best = candidates
    .filter((route) => !query.via.length || route.compareRole === 'via')
    .sort((a, b) => a.metrics.transitDays - b.metrics.transitDays)[0]
  const title = best ? routeTitle(best) : undefined
  const adopt =
    best &&
    title &&
    action('adopt', pair(`采纳 ${title.zh}`, `Adopt ${title.en}`), {
      type: 'route',
      query,
      option: decisionSignature(best),
    })
  const atRisk = branch?.warehouses.filter((w) => w.level !== 'healthy') ?? []
  if (topic === 'inventory' && !branch?.warehouses.length) {
    return {
      id: createId(), role: 'assistant' as const,
      text: '当前没有可用的 MiroFish 仓库评估数据，无法判断库存风险或打开中东非仓网演示。',
      trace: 'MiroFish', actions: [], entities: [],
    }
  }
  const context = pair(
    `当前已选 ${selected.length} 个事件，涉及 ${impacted.length} 条线路。`,
    `You have ${selected.length} selected events covering ${impacted.length} lanes.`,
  )
  const branchSummary = branch
    ? pair(
        `${simulationTracks[branch.track].zh}的可能性为${likelihoodLabels[branch.likelihood].zh}，时效影响 ${formatDelay(branch.delayDays, 'zh')}，成本压力${pressureLabels[branch.costPressure].zh}。${branch.summary.zh} ${branch.assessment?.zh ?? ''}`,
        `${simulationTracks[branch.track].en} has ${likelihoodLabels[branch.likelihood].en.toLowerCase()} likelihood. Lead-time impact is ${formatDelay(branch.delayDays, 'en')} and cost pressure is ${pressureLabels[branch.costPressure].en.toLowerCase()}. ${branch.summary.en} ${branch.assessment?.en ?? ''}`,
      )
    : pair('当前没有可用的推演结果。', 'No simulation result is available yet.')
  const highest = selected[0] ?? state.events[0]
  const topThree = state.events.slice(0, 3)
  const overrides = getRouteParamOverrides()
  const adopted = Object.entries(state.adoptedRoutes).filter(([, saved]) => sameParams(saved, overrides))
  const outcomes = {
    risks: {
      answer: mentionedEvent
        ? mentionedEvent.summary
        : pair(
            `${context.zh} 最高风险信号是${highest.title.zh}（${highest.score}/100）。${highest.summary.zh}`,
            `${context.en} The highest-scoring signal is ${highest.title.en} (${highest.score}/100). ${highest.summary.en}`,
          ),
      actions: [select, next(2)],
      entities: [(mentionedEvent ?? highest).id],
    },
    select: {
      answer: pair(
        `三项核心事件覆盖${topThree.map((e) => e.shortLabel?.zh ?? e.title.zh).join('、')}。可以将它们一起带入推演。`,
        `The three core events cover ${topThree.map((e) => e.shortLabel?.en ?? e.title.en).join(', ')}. You can simulate them together.`,
      ),
      actions: [select, next(2)],
      entities: topThree.map((event) => event.id),
    },
    lanes: {
      answer: pair(
        `${context.zh} ${impacted.length ? '优先核对 ' + impacted.slice(0, 3).join('、') + '。' : ''}`,
        `${context.en} ${impacted.length ? 'Review ' + impacted.slice(0, 3).join(', ') + ' first.' : ''}`,
      ),
      actions: [next(2), next('playground')],
      entities: impacted.slice(0, 3),
    },
    branch: {
      answer: branchSummary,
      actions: [run, next('playground')],
      entities: selected.slice(0, 3).map((event) => event.id),
    },
    run: {
      answer: pair(
        `引擎将使用 ${selected.length} 个事件和 ${state.personas.filter((p) => p.enabled).length} 个启用人设，推演三轮行动、可能性与库存水位。`,
        `The engine will model three rounds of actions, likelihood and inventory levels using ${selected.length} events and ${state.personas.filter((p) => p.enabled).length} enabled personas.`,
      ),
      actions: [run],
      entities: [],
    },
    inventory: {
      answer: !branch
        ? branchSummary
        : pair(
            atRisk.length
              ? `需要关注的仓库：${atRisk.map((w) => `${w.warehouse.zh}（${inventoryLabels[w.level].zh}）`).join('、')}。`
              : '该分支下各仓库存水位健康。',
            atRisk.length
              ? `Warehouses to watch: ${atRisk.map((w) => `${w.warehouse.en} (${inventoryLabels[w.level].en})`).join(', ')}.`
              : 'Every warehouse has a healthy inventory level in this branch.',
          ),
      actions: [action('inventory', pair('打开中东非仓网演示', 'Try node strategies'), { type: 'playground', view: 'nodes' })],
      entities: atRisk.flatMap((w) => (w.inventoryAnchor ? [w.inventoryAnchor] : [])),
    },
    routes: {
      answer:
        best && title
          ? pair(
              `${planLabel(query, 'zh', state.lanes)} 当前最快的可用方案是 ${title.zh}，预计 ${best.metrics.transitDays.toFixed(1)} 天，时效变化 ${formatDeltaDays(best.deltaDays, 'zh')}，成本比 ${formatCostMultiplier(best.costMultiplier)}。${best.modeled ? '此线路为估算。' : ''}`,
              `The fastest available option for ${planLabel(query, 'en', state.lanes)} is ${title.en} at ${best.metrics.transitDays.toFixed(1)} days. Lead-time change ${formatDeltaDays(best.deltaDays, 'en')}, cost ratio ${formatCostMultiplier(best.costMultiplier)}.${best.modeled ? ' This route is estimated.' : ''}`,
            )
          : query.modes.length
            ? pair('当前条件下无可用替代线路。', 'No alternative satisfies the current settings.')
            : pair('请先在路径推演中选择运输方式。', 'Select a transport mode in the route lab first.'),
      actions: [...(adopt ? [adopt] : []), action('routes', pair('打开路径推演', 'Open route planning'), { type: 'playground', view: 'routes' })],
      entities: [lane],
    },
    nodes: {
      answer: pair(
        `迪拜仓停运 Mock 试算中，当前选择${chosen.join('、') || '为空'}，需求覆盖率 ${trial.coverage.toFixed(1)}%，每日未承接 ${trial.gap} 单。90 天增量成本为 ${trial.cost} 万美元。`,
        `Mock coverage: ${trial.coverage.toFixed(1)}%`,
      ),
      actions: [action('network', pair('打开仓网重构', 'Network'), { type: 'playground', view: 'nodes' })],
      entities: [],
    },
    selection: {
      answer: pair(
        `已采纳线路 · ${adopted.map(([, {query, option}]) => planLabel(query, 'zh', state.lanes) + '（' + routeTitle(option).zh + '）').join('、') || '暂无'}。中东非试算选仓 · ${chosen.join('、') || '暂无'}。`,
        `${adopted.length} adopted routes and ${chosen.length} trial hubs.`,
      ),
      actions: [next('playground')],
      entities: adopted.map(([id]) => id),
    },
    context: {
      answer: pair(
        `${context.zh} ${branchSummary.zh} 你可以询问具体事件、仓库库存、线路选择或节点策略。`,
        `${context.en} ${branchSummary.en} Try asking about an event, warehouse stock, route choice or node strategy.`,
      ),
      actions: state.stage === 1 ? [next(2)] : [next('playground')],
      entities: [lane],
    },
  }
  const outcome = outcomes[topic as keyof typeof outcomes] ?? outcomes.context
  return {
    id: createId(),
    role: 'assistant',
    text: outcome.answer[lang],
    trace: pair(
      `读取阶段、${selected.length} 个事件、当前分支与 ${state.avoidedAnchors.length} 个避让点，并核对情景模型。`,
      `Loaded the active stage, ${selected.length} selected events, the selected branch and ${state.avoidedAnchors.length} avoidance settings. Evaluated the local scenario model.`,
    )[lang],
    entities: outcome.entities,
    actions: outcome.actions,
  }
}

export function CopilotPanel({
  state,
  atlasOpen = false,
  playgroundOpen = false,
  close,
  send,
  execute,
}: {
  state: AppState
  atlasOpen?: boolean
  playgroundOpen?: boolean
  close: () => void
  send: (question: string, intent?: string) => void
  execute: (action: CopilotAction) => Promise<boolean>
}) {
  const t = translator(state.language)
  const activePromptKey = atlasOpen ? 'atlas' : playgroundOpen ? state.decisionView : state.stage
  const contextLabel = atlasOpen
    ? state.language === 'zh'
      ? '全球航网'
      : 'Network Atlas'
    : playgroundOpen
      ? t(state.decisionView === 'routes' ? 'routeLab' : 'nodeLab')
      : t(state.stage === 1 ? 'stage1' : 'stage2')
  const [input, setInput] = useState('')
  const [mention, setMention] = useState(false)
  const [completed, setCompleted] = useState<string[]>([])
  const [pending, setPending] = useState<string[]>([])
  const [failed, setFailed] = useState<string[]>([])
  const body = useRef<HTMLDivElement>(null)
  const entry = useRef<HTMLInputElement>(null)
  useEffect(() => {
    body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' })
  }, [state.messages.length, state.copilotOpen])
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!input.trim()) return
    send(input.trim())
    setInput('')
    setMention(false)
  }
  const insert = (id: string) => {
    setInput((text) => [text.replace(/@[\w:-]*$/, '').trimEnd(), `@${id} `].filter(Boolean).join(' '))
    setMention(false)
    entry.current?.focus()
  }
  const entities = [
    ...new Set([
      state.laneId,
      ...state.selectedEventIds,
      'port:OMSLL',
      'port:AEFJR',
      'city:AEDXB',
      'city:SARUH',
    ]),
  ]
  return (
    <aside
      className={`copilot-panel ${state.copilotOpen ? 'open' : ''}`}
      aria-label="Copilot AI"
      inert={!state.copilotOpen}
    >
      <header>
        <span className="copilot-avatar">
          <Sparkles size={18} />
        </span>
        <div>
          <h2>Copilot AI</h2>
          <small>{t('scenarioAssistant')}</small>
        </div>
        <button className="icon-button" aria-label={t('close')} onClick={close}>
          <X size={19} />
        </button>
      </header>
      <div className="copilot-context">
        <span>{t('context')}</span>
        <div className="chip-row">
          <Badge tone="violet">{contextLabel}</Badge>
          <Badge>
            {state.selectedEventIds.length} {t('eventsSelected')}
          </Badge>
          {activePromptKey === 'routes' && <Badge>{planLabel(currentRouteQuery(state), state.language, state.lanes)}</Badge>}
          {activePromptKey === 'nodes' && <Badge>{(state.meaHubs ?? presets[2].ids).length} 仓</Badge>}
        </div>
      </div>
      <div className="copilot-body" ref={body} aria-live="polite">
        {state.messages.length === 0 && (
          <div className="chat-message assistant">
            <p>{t('copilotIntro')}</p>
          </div>
        )}
        {state.messages.map((message) => (
          <div key={message.id} className={`chat-message ${message.role}`}>
            {message.trace && (
              <details className="thinking-trace">
                <summary>
                  <BrainCircuit size={14} />
                  {t('thinking')}
                  <ChevronDown size={13} />
                </summary>
                <p>{message.trace}</p>
              </details>
            )}
            <p>{message.text}</p>
            {message.entities?.length ? (
              <div className="chip-row">
                {message.entities.map((entity) => (
                  <button key={entity} className="chip entity" onClick={() => insert(entity)}>
                    @{entity}
                  </button>
                ))}
              </div>
            ) : null}
            {message.actions?.map((item) => {
              const key = message.id + item.id
              const done = completed.includes(key)
              const blocked = item.action.type === 'run' && state.simulationStatus === 'loading'
              return (
                <button
                  key={key}
                  className="button chat-action"
                  disabled={done || blocked || pending.includes(key)}
                  onClick={async () => {
                    setPending((keys) => [...keys, key])
                    setFailed((keys) => keys.filter((id) => id !== key))
                    const success = await execute(item.action).catch(() => false)
                    if (success) setCompleted((keys) => [...keys, key])
                    else setFailed((keys) => [...keys, key])
                    setPending((keys) => keys.filter((id) => id !== key))
                  }}
                >
                  {done
                    ? t('implemented')
                    : failed.includes(key)
                      ? state.language === 'zh'
                        ? '操作未应用 · 重试'
                        : 'Action failed · Retry'
                      : item.label}
                  <ArrowRight size={13} />
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <div className="copilot-prompts">
        {prompts[activePromptKey].map((prompt) => (
          <button
            className="chip"
            key={prompt.intent}
            onClick={() => send(prompt.label[state.language], prompt.intent)}
          >
            <ArrowDownRight size={12} />
            {prompt.label[state.language]}
          </button>
        ))}
      </div>
      <form className="chat-form" onSubmit={submit}>
        {mention && (
          <div className="mention-list">
            {entities
              .filter((id) =>
                id.toLowerCase().includes((input.match(/@([\w:-]*)$/)?.[1] ?? '').toLowerCase()),
              )
              .map((id) => (
                <button type="button" key={id} className="chip entity" onClick={() => insert(id)}>
                  @{id}
                </button>
              ))}
          </div>
        )}
        <button
          type="button"
          className="icon-button"
          aria-expanded={mention}
          aria-label="@entity"
          onClick={() => {
            setMention(!mention)
            entry.current?.focus()
          }}
        >
          <AtSign size={17} />
        </button>
        <input
          ref={entry}
          aria-label={t('ask')}
          placeholder={t('ask')}
          value={input}
          onChange={(event) => {
            setInput(event.target.value)
            setMention(/@[\w:-]*$/.test(event.target.value))
          }}
        />
        <button className="icon-button send-button" aria-label={t('send')} disabled={!input.trim()}>
          <Send size={16} />
        </button>
      </form>
    </aside>
  )
}
