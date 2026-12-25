import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  appendReportChatHistory,
  DEFAULT_REPORT_ID,
  DEFAULT_SIMULATION_ID,
  MIROFISH_AGENT_REGISTRY,
  MIROFISH_PROXY_BASE,
  MirofishAgentClient,
  MirofishApiError,
  resolveMirofishAgentId,
  RETRY_DELAYS_MS,
  type ReportChatTurn,
} from '../mirofishAgentApi'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

describe('mirofishAgentApi', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('defines the full 26-agent registry (0..25) and resolves matched/unmatched entities', () => {
    expect(MIROFISH_AGENT_REGISTRY).toHaveLength(26)
    expect(MIROFISH_AGENT_REGISTRY.map(a => a.agent_id)).toEqual(
      Array.from({ length: 26 }, (_, i) => i),
    )
    expect(MIROFISH_AGENT_REGISTRY[0]).toMatchObject({ agent_id: 0, node_id: 'CN_FAB' })
    expect(MIROFISH_AGENT_REGISTRY[25]).toMatchObject({ agent_id: 25, node_id: 'LSP_MSK' })

    expect(resolveMirofishAgentId('HUB_AE_DXB')).toEqual({ agentId: 1, matched: true })
    expect(resolveMirofishAgentId('HUB_DXB_JAFZA')).toEqual({ agentId: 1, matched: true })
    expect(resolveMirofishAgentId('LSP_SEA_MAIN')).toEqual({ agentId: 25, matched: true })
    expect(resolveMirofishAgentId('UNKNOWN_NODE_XYZ')).toEqual({ agentId: 1, matched: false })
  })

  it('parses successful responses across all endpoints via /api/mirofish proxy', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/health')) {
        return jsonResponse({ status: 'ok' })
      }
      if (url.endsWith('/api/simulation/env-status')) {
        return jsonResponse({ success: true, data: { env_alive: false } })
      }
      if (url.endsWith(`/api/profiles/simulation/${DEFAULT_SIMULATION_ID}/review`)) {
        return jsonResponse({
          success: true,
          data: { agents: [{ agent_id: 1, node_id: 'HUB_AE_DXB', name: '迪拜交付中心' }] },
        })
      }
      if (url.endsWith('/api/report/chat')) {
        return jsonResponse({
          success: true,
          data: {
            response: '## 结论\n建议切换湾外短驳。',
            tool_calls: [{ name: 'query_report', parameters: { q: '核心结论' } }],
            sources: ['report_dc4f5894eba5#s1'],
          },
        })
      }
      if (url.endsWith('/api/simulation/interview')) {
        return jsonResponse({
          success: true,
          data: {
            result: {
              agent_id: 1,
              agent_name: '迪拜交付中心',
              platform: 'reddit',
              mode: 'archived_replay',
              notice: '【存档回访】非实时行动。',
              prompt: '你最需要总部确认什么？',
              response: '【存档回访】非实时行动。\n\n请确认 P1 配额。',
              response_body: '请确认 P1 配额。',
              source_action_count: 4,
              timestamp: '2026-12-24T12:00:00Z',
            },
          },
        })
      }
      if (url.endsWith('/api/simulation/interview/history')) {
        return jsonResponse({
          success: true,
          data: { count: 1, history: [] },
        })
      }
      return jsonResponse({ success: false, error: 'unexpected url' }, 404)
    })

    const client = new MirofishAgentClient({ fetchImpl })

    expect(await client.checkHealth()).toEqual({ status: 'ok' })
    expect(await client.getEnvStatus()).toEqual({ env_alive: false })
    expect((await client.getSimulationAgentsReview()).agents).toHaveLength(1)

    const chat = await client.reportChat({ message: '核心结论', chat_history: [] })
    expect(chat.response).toContain('结论')
    expect(chat.tool_calls?.[0].name).toBe('query_report')
    expect(chat.sources).toEqual(['report_dc4f5894eba5#s1'])

    const interview = await client.interviewAgent({
      agent_id: 1,
      prompt: '你最需要总部确认什么？',
      platform: 'reddit',
    })
    expect(interview.mode).toBe('archived_replay')
    expect(interview.notice).toContain('存档回访')
    expect(interview.response_body).toContain('P1')

    const history = await client.getInterviewHistory({ agent_id: 1, platform: 'reddit', limit: 5 })
    expect(history.count).toBe(1)

    for (const call of calls) {
      expect(call.url.startsWith(MIROFISH_PROXY_BASE)).toBe(true)
    }
  })

  it('throws backend error verbatim on success:false without retrying and logs traceback only to console', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sleepImpl = vi.fn(async () => {})
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        success: false,
        error: '报告索引尚未构建',
        traceback: 'Traceback (most recent call last): secret stack',
      }),
    )

    const client = new MirofishAgentClient({ fetchImpl, sleepImpl })
    await expect(client.reportChat({ message: 'hi', chat_history: [] })).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof MirofishApiError &&
        err.message === '报告索引尚未构建' &&
        !err.message.includes('Traceback') &&
        err.retryable === false,
    )

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleepImpl).not.toHaveBeenCalled()
    expect(consoleSpy).toHaveBeenCalledWith(
      '[mirofish]',
      '/api/report/chat',
      200,
      'Traceback (most recent call last): secret stack',
    )
  })

  it.each([400, 404])('does not retry on HTTP %i and surfaces backend error', async status => {
    const sleepImpl = vi.fn(async () => {})
    const msg = status === 400 ? '缺少必填参数 platform' : '未知 simulation_id'
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse({ success: false, error: msg }, status),
    )

    const client = new MirofishAgentClient({ fetchImpl, sleepImpl })
    await expect(
      client.interviewAgent({ agent_id: 1, prompt: 'test', platform: 'reddit' }),
    ).rejects.toMatchObject({ message: msg, status, retryable: false })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(sleepImpl).not.toHaveBeenCalled()
  })

  it('retries HTTP 500 exactly 3 times with 2s, 5s, 10s delays and logs traceback without exposing it', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sleepDelays: number[] = []
    const sleepImpl = vi.fn(async (ms: number) => {
      sleepDelays.push(ms)
    })
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        {
          success: false,
          error: '服务内部异常',
          traceback: 'Traceback internal line 42',
        },
        500,
      ),
    )

    const client = new MirofishAgentClient({ fetchImpl, sleepImpl })
    await expect(client.reportChat({ message: 'ping', chat_history: [] })).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof MirofishApiError &&
        err.status === 500 &&
        err.message === '服务内部异常' &&
        !err.message.includes('Traceback'),
    )

    expect(fetchImpl).toHaveBeenCalledTimes(4)
    expect(sleepDelays).toEqual([...RETRY_DELAYS_MS])
    expect(consoleSpy).toHaveBeenCalledTimes(4)
  })

  it('retries on 504, empty body, and network error, succeeding when a later retry returns 200', async () => {
    const sleepDelays: number[] = []
    const sleepImpl = vi.fn(async (ms: number) => {
      sleepDelays.push(ms)
    })

    let call = 0
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      call++
      if (call === 1) return jsonResponse({ success: false, error: '网关超时' }, 504)
      if (call === 2) return new Response('', { status: 200 })
      if (call === 3) throw new TypeError('Failed to fetch')
      return jsonResponse({ success: true, data: { response: '恢复成功' } })
    })

    const client = new MirofishAgentClient({ fetchImpl, sleepImpl })
    const res = await client.reportChat({ message: 'check', chat_history: [] })
    expect(res.response).toBe('恢复成功')
    expect(fetchImpl).toHaveBeenCalledTimes(4)
    expect(sleepDelays).toEqual([2_000, 5_000, 10_000])
  })

  it('keeps multi-turn report chat history +2 per success and excludes current message from request payload', async () => {
    const payloads: Array<{ message: string; chat_history: ReportChatTurn[] }> = []
    const fetchImpl = vi.fn<typeof fetch>(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body)) as {
        simulation_id: string
        report_id: string
        message: string
        chat_history: ReportChatTurn[]
      }
      expect(parsed.simulation_id).toBe(DEFAULT_SIMULATION_ID)
      expect(parsed.report_id).toBe(DEFAULT_REPORT_ID)
      payloads.push({ message: parsed.message, chat_history: parsed.chat_history })
      return jsonResponse({
        success: true,
        data: { response: `回复：${parsed.message}` },
      })
    })

    const client = new MirofishAgentClient({ fetchImpl })
    let history: ReportChatTurn[] = []

    const turn1 = await client.reportChat({ message: '第一问', chat_history: history })
    history = appendReportChatHistory(history, '第一问', turn1.response)
    expect(history).toHaveLength(2)

    const turn2 = await client.reportChat({ message: '第二问', chat_history: history })
    history = appendReportChatHistory(history, '第二问', turn2.response)
    expect(history).toHaveLength(4)

    expect(payloads[0]).toEqual({ message: '第一问', chat_history: [] })
    expect(payloads[1]).toEqual({
      message: '第二问',
      chat_history: [
        { role: 'user', content: '第一问' },
        { role: 'assistant', content: '回复：第一问' },
      ],
    })
  })

  it('sends integer agent_id, explicit platform, timeout, and no chat_history for interviews', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    let sentBody: Record<string, unknown> = {}
    const fetchImpl = vi.fn<typeof fetch>(async (_input, init) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return jsonResponse({
        success: true,
        data: {
          result: {
            agent_id: 21,
            agent_name: 'Aramex',
            platform: 'twitter',
            mode: 'archived_replay',
            notice: '【存档回访】测试',
            prompt: '确认车队时隙',
            response: '【存档回访】测试\n\n已预留。',
            response_body: '已预留。',
          },
        },
      })
    })

    const client = new MirofishAgentClient({ fetchImpl })
    await client.interviewAgent({
      agent_id: 21,
      prompt: '确认车队时隙',
      platform: 'twitter',
      timeout: 90,
    })

    expect(sentBody).toEqual({
      simulation_id: DEFAULT_SIMULATION_ID,
      report_id: DEFAULT_REPORT_ID,
      agent_id: 21,
      prompt: '确认车队时隙',
      platform: 'twitter',
      timeout: 90,
    })
    expect(Number.isInteger(sentBody.agent_id)).toBe(true)
    expect('chat_history' in sentBody).toBe(false)
    expect(timeoutSpy).toHaveBeenCalledWith(120_000)
  })
})
