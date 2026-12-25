import { pair as p } from '../i18n'
import type { Localized } from '../types'

export const MIROFISH_PROXY_BASE = '/api/mirofish'
export const DEFAULT_SIMULATION_ID =
  import.meta.env.VITE_MIROFISH_SIMULATION_ID?.trim() || 'sim_db9f15fe6e75'
export const DEFAULT_REPORT_ID =
  import.meta.env.VITE_MIROFISH_REPORT_ID?.trim() || 'report_dc4f5894eba5'

export const RETRY_DELAYS_MS = [2_000, 5_000, 10_000] as const
export const REPORT_CHAT_TIMEOUT_MS = 120_000
export const DEFAULT_INTERVIEW_TIMEOUT_SEC = 90

export type MirofishPlatform = 'reddit' | 'twitter'

export interface MirofishAgentRegistryEntry {
  agent_id: number
  node_id: string
  name: Localized
}

export const MIROFISH_AGENT_REGISTRY: readonly MirofishAgentRegistryEntry[] = [
  { agent_id: 0, node_id: 'CN_FAB', name: p('深圳供应中心', 'Shenzhen Supply Center') },
  { agent_id: 1, node_id: 'HUB_AE_DXB', name: p('迪拜交付中心', 'Dubai Delivery Hub') },
  { agent_id: 2, node_id: 'WH_AE_DXB', name: p('阿联酋中心仓', 'UAE Central Warehouse') },
  { agent_id: 3, node_id: 'WH_SA_RUH', name: p('沙特中心仓', 'Saudi Central Warehouse') },
  { agent_id: 4, node_id: 'WH_KW_KWI', name: p('科威特电商仓', 'Kuwait eCommerce Warehouse') },
  { agent_id: 5, node_id: 'WH_QA_DOH', name: p('卡塔尔电商仓', 'Qatar eCommerce Warehouse') },
  { agent_id: 6, node_id: 'WH_EG_CAI', name: p('埃及备件仓', 'Egypt Spare Parts Warehouse') },
  { agent_id: 7, node_id: 'WH_ZA_JNB', name: p('南非中心仓', 'South Africa Central Warehouse') },
  { agent_id: 8, node_id: 'CUSTOMS_CN', name: p('中国出口报关行', 'China Export Customs Broker') },
  { agent_id: 9, node_id: 'TERMINAL_DXB', name: p('杰贝阿里码头运营方', 'Jebel Ali Terminal Operator') },
  { agent_id: 10, node_id: 'AIRPORT_PRD_OP', name: p('珠三角空运口岸群货站运营方', 'PRD Air Cargo Terminal Operator') },
  { agent_id: 11, node_id: 'AIRPORT_DXB_OP', name: p('迪拜空港货站运营方（DXB/DWC）', 'Dubai Airport Cargo Operator (DXB/DWC)') },
  { agent_id: 12, node_id: 'AIRPORT_AUH_OP', name: p('阿布扎比机场货站运营方', 'Abu Dhabi Airport Cargo Operator') },
  { agent_id: 13, node_id: 'AIRPORT_RUH_OP', name: p('利雅得机场货站运营方', 'Riyadh Airport Cargo Operator') },
  { agent_id: 14, node_id: 'AIRPORT_MCT_OP', name: p('马斯卡特机场货站运营方', 'Muscat Airport Cargo Operator') },
  { agent_id: 15, node_id: 'ATC_CN', name: p('中国民航空管局（出发/时隙）', 'CAAC ATC (Departure/Slots)') },
  { agent_id: 16, node_id: 'ATC_UAE', name: p('阿联酋空管局/民航当局（到达/飞越）', 'UAE GCAA ATC (Arrival/Overflight)') },
  { agent_id: 17, node_id: 'LSP_SINOTRANS', name: p('中国外运', 'Sinotrans') },
  { agent_id: 18, node_id: 'LSP_CEVA', name: p('CEVA', 'CEVA') },
  { agent_id: 19, node_id: 'LSP_CTS', name: p('CTS', 'CTS') },
  { agent_id: 20, node_id: 'LSP_DSV', name: p('DSV', 'DSV') },
  { agent_id: 21, node_id: 'LSP_ARAMEX', name: p('Aramex', 'Aramex') },
  { agent_id: 22, node_id: 'LSP_LINDE', name: p('林德', 'Linde') },
  { agent_id: 23, node_id: 'LSP_WANHAI', name: p('WANHAI', 'WANHAI') },
  { agent_id: 24, node_id: 'LSP_CMA', name: p('CMA', 'CMA') },
  { agent_id: 25, node_id: 'LSP_MSK', name: p('MSK', 'MSK') },
] as const

const STUDIO_ENTITY_TO_AGENT_ID: Record<string, number> = {
  FAC_SZ: 0,
  HUB_DXB_JAFZA: 1,
  WH_UAE_DXB: 2,
  WH_SA_RUH: 3,
  WH_EG_CAI: 6,
  LSP_CN_EXP_CUS: 8,
  LSP_JAFZA_YARD: 9,
  LSP_AIR_CARGO: 11,
  LSP_GLOBAL_COORD: 17,
  LSP_GCC_DIST: 21,
  LSP_SEA_MAIN: 25,
}

export function resolveMirofishAgentId(localEntityId: string): { agentId: number; matched: boolean } {
  const normalized = localEntityId.trim()
  if (!normalized) return { agentId: 1, matched: false }

  const exact = MIROFISH_AGENT_REGISTRY.find(
    entry => entry.node_id.toLowerCase() === normalized.toLowerCase(),
  )
  if (exact) return { agentId: exact.agent_id, matched: true }

  const aliased = STUDIO_ENTITY_TO_AGENT_ID[normalized] ?? STUDIO_ENTITY_TO_AGENT_ID[normalized.toUpperCase()]
  if (aliased !== undefined) return { agentId: aliased, matched: true }

  return { agentId: 1, matched: false }
}

export function findRegistryAgent(agentId: number): MirofishAgentRegistryEntry | undefined {
  return MIROFISH_AGENT_REGISTRY.find(entry => entry.agent_id === agentId)
}

export interface ReportChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface ReportChatToolCall {
  name: string
  parameters?: Record<string, unknown>
}

export interface ReportChatData {
  response: string
  tool_calls?: ReportChatToolCall[]
  sources?: string[]
}

export interface ReportChatParams {
  simulation_id?: string
  report_id?: string
  message: string
  chat_history: ReportChatTurn[]
}

export interface SimulationInterviewResult {
  agent_id: number
  agent_name: string
  platform: MirofishPlatform
  mode?: string
  notice: string
  prompt: string
  response: string
  response_body: string
  source_action_count?: number
  timestamp?: string
}

export interface InterviewAgentParams {
  simulation_id?: string
  report_id?: string
  agent_id: number
  prompt: string
  platform: MirofishPlatform
  timeout?: number
}

export interface InterviewHistoryParams {
  simulation_id?: string
  platform?: MirofishPlatform
  agent_id?: number
  limit?: number
}

export interface InterviewHistoryData {
  count: number
  history: SimulationInterviewResult[]
}

export interface EnvStatusData {
  env_alive: boolean
}

export interface AgentReviewItem {
  agent_id: number
  node_id: string
  name: string
}

export interface AgentReviewData {
  agents: AgentReviewItem[]
}

export interface HealthData {
  status: string
}

export interface RequestOptions {
  signal?: AbortSignal
  timeoutMs?: number
}

interface EnvelopeResponse<T> {
  success?: boolean
  data?: T
  error?: string
  traceback?: string
}

export class MirofishApiError extends Error {
  readonly status?: number
  readonly retryable: boolean

  constructor(message: string, opts: { status?: number; retryable: boolean; cause?: unknown }) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined)
    this.name = 'MirofishApiError'
    this.status = opts.status
    this.retryable = opts.retryable
  }
}

export function appendReportChatHistory(
  history: ReportChatTurn[],
  userMessage: string,
  assistantReply: string,
): ReportChatTurn[] {
  return [
    ...history,
    { role: 'user', content: userMessage },
    { role: 'assistant', content: assistantReply },
  ]
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })

function composeAttemptSignal(timeoutMs: number, callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  if (!callerSignal) return timeoutSignal
  return AbortSignal.any([callerSignal, timeoutSignal])
}

export interface MirofishAgentClientOptions {
  baseUrl?: string
  fetchImpl?: typeof fetch
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>
  retryDelaysMs?: readonly number[]
}

const RETRYABLE_HTTP_STATUSES = new Set([500, 502, 503, 504])

export class MirofishAgentClient {
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly sleepImpl: (ms: number, signal?: AbortSignal) => Promise<void>
  private readonly retryDelaysMs: readonly number[]

  constructor(options: MirofishAgentClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? MIROFISH_PROXY_BASE).replace(/\/+$/, '')
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
    this.sleepImpl = options.sleepImpl ?? defaultSleep
    this.retryDelaysMs = options.retryDelaysMs ?? RETRY_DELAYS_MS
  }

  private async requestEnvelope<T>(
    path: string,
    init: RequestInit,
    timeoutMs: number,
    callerSignal?: AbortSignal,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`
    const maxAttempts = this.retryDelaysMs.length + 1

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (callerSignal?.aborted) {
        throw callerSignal.reason
      }

      let apiError: MirofishApiError | null = null
      try {
        const signal = composeAttemptSignal(timeoutMs, callerSignal)
        const response = await this.fetchImpl(url, {
          ...init,
          headers: {
            Accept: 'application/json',
            ...(init.body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
            ...init.headers,
          },
          signal,
        })

        const rawText = await response.text()

        if (!response.ok) {
          let errorMessage = `HTTP ${response.status}`
          if (rawText.trim()) {
            try {
              const parsed = JSON.parse(rawText) as EnvelopeResponse<unknown>
              if (parsed?.traceback) {
                console.error('[mirofish]', path, response.status, parsed.traceback)
              }
              if (typeof parsed?.error === 'string' && parsed.error.trim()) {
                errorMessage = parsed.error
              }
            } catch {
              // Non-JSON error body falls back to HTTP status string.
            }
          }
          apiError = new MirofishApiError(errorMessage, {
            status: response.status,
            retryable: RETRYABLE_HTTP_STATUSES.has(response.status),
          })
        } else if (!rawText.trim()) {
          apiError = new MirofishApiError('服务返回空响应', {
            status: response.status,
            retryable: true,
          })
        } else {
          let parsed: EnvelopeResponse<T>
          try {
            parsed = JSON.parse(rawText) as EnvelopeResponse<T>
          } catch (cause) {
            apiError = new MirofishApiError('服务响应格式无效', {
              status: response.status,
              retryable: true,
              cause,
            })
            parsed = {}
          }

          if (!apiError) {
            if (parsed.success === false) {
              if (parsed.traceback) {
                console.error('[mirofish]', path, response.status, parsed.traceback)
              }
              throw new MirofishApiError(
                typeof parsed.error === 'string' && parsed.error.trim() ? parsed.error : '请求失败',
                { status: response.status, retryable: false },
              )
            }
            if (parsed.success === true) {
              return parsed.data as T
            }
            apiError = new MirofishApiError('服务响应缺少 success 字段', {
              status: response.status,
              retryable: true,
            })
          }
        }
      } catch (err) {
        if (callerSignal?.aborted) {
          throw err
        }
        if (err instanceof MirofishApiError) {
          apiError = err
        } else {
          const message = err instanceof Error && err.message ? err.message : '网络请求失败'
          apiError = new MirofishApiError(message, { retryable: true, cause: err })
        }
      }

      if (!apiError.retryable || attempt >= this.retryDelaysMs.length) {
        throw apiError
      }
      await this.sleepImpl(this.retryDelaysMs[attempt], callerSignal)
    }

    throw new MirofishApiError('请求重试已达上限', { retryable: false })
  }

  async reportChat(params: ReportChatParams, options: RequestOptions = {}): Promise<ReportChatData> {
    const body = {
      simulation_id: params.simulation_id ?? DEFAULT_SIMULATION_ID,
      report_id: params.report_id ?? DEFAULT_REPORT_ID,
      message: params.message,
      chat_history: params.chat_history.map(turn => ({ role: turn.role, content: turn.content })),
    }
    return this.requestEnvelope<ReportChatData>(
      '/api/report/chat',
      { method: 'POST', body: JSON.stringify(body) },
      options.timeoutMs ?? REPORT_CHAT_TIMEOUT_MS,
      options.signal,
    )
  }

  async interviewAgent(
    params: InterviewAgentParams,
    options: RequestOptions = {},
  ): Promise<SimulationInterviewResult> {
    if (!Number.isInteger(params.agent_id) || params.agent_id < 0 || params.agent_id > 25) {
      throw new MirofishApiError('agent_id 必须为 0..25 的整数', { retryable: false })
    }
    if (params.platform !== 'reddit' && params.platform !== 'twitter') {
      throw new MirofishApiError('platform 必须为 reddit 或 twitter', { retryable: false })
    }
    const timeoutSec = params.timeout ?? DEFAULT_INTERVIEW_TIMEOUT_SEC
    const body = {
      simulation_id: params.simulation_id ?? DEFAULT_SIMULATION_ID,
      report_id: params.report_id ?? DEFAULT_REPORT_ID,
      agent_id: params.agent_id,
      prompt: params.prompt,
      platform: params.platform,
      timeout: timeoutSec,
    }
    const clientTimeoutMs = Math.max((timeoutSec + 30) * 1000, options.timeoutMs ?? 0)
    const data = await this.requestEnvelope<{ result: SimulationInterviewResult }>(
      '/api/simulation/interview',
      { method: 'POST', body: JSON.stringify(body) },
      clientTimeoutMs,
      options.signal,
    )
    return data.result
  }

  async getInterviewHistory(
    params: InterviewHistoryParams = {},
    options: RequestOptions = {},
  ): Promise<InterviewHistoryData> {
    const body: Record<string, unknown> = {
      simulation_id: params.simulation_id ?? DEFAULT_SIMULATION_ID,
      limit: params.limit ?? 20,
    }
    if (params.platform) body.platform = params.platform
    if (params.agent_id !== undefined) body.agent_id = params.agent_id
    return this.requestEnvelope<InterviewHistoryData>(
      '/api/simulation/interview/history',
      { method: 'POST', body: JSON.stringify(body) },
      options.timeoutMs ?? 30_000,
      options.signal,
    )
  }

  async getEnvStatus(
    simulationId: string = DEFAULT_SIMULATION_ID,
    options: RequestOptions = {},
  ): Promise<EnvStatusData> {
    return this.requestEnvelope<EnvStatusData>(
      '/api/simulation/env-status',
      { method: 'POST', body: JSON.stringify({ simulation_id: simulationId }) },
      options.timeoutMs ?? 15_000,
      options.signal,
    )
  }

  async getSimulationAgentsReview(
    simulationId: string = DEFAULT_SIMULATION_ID,
    options: RequestOptions = {},
  ): Promise<AgentReviewData> {
    return this.requestEnvelope<AgentReviewData>(
      `/api/profiles/simulation/${encodeURIComponent(simulationId)}/review`,
      { method: 'GET' },
      options.timeoutMs ?? 15_000,
      options.signal,
    )
  }

  async checkHealth(options: RequestOptions = {}): Promise<HealthData> {
    const signal = composeAttemptSignal(options.timeoutMs ?? 10_000, options.signal)
    const response = await this.fetchImpl(`${this.baseUrl}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    })
    if (!response.ok) {
      throw new MirofishApiError(`HTTP ${response.status}`, {
        status: response.status,
        retryable: RETRYABLE_HTTP_STATUSES.has(response.status),
      })
    }
    return (await response.json()) as HealthData
  }
}

export const mirofishAgentClient = new MirofishAgentClient()
