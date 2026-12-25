import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

const DEFAULT_SIMULATION_ID = 'sim_db9f15fe6e75'
const DEFAULT_REPORT_ID = 'report_dc4f5894eba5'
const ARCHIVED_NOTICE =
  '【存档回访】本回答基于仿真存档画像与该角色本轮已记录动作生成，非实时行动，不代表真实企业。'

interface MockAgent {
  agent_id: number
  node_id: string
  name: string
}

const MOCK_AGENTS: MockAgent[] = [
  { agent_id: 0, node_id: 'CN_FAB', name: '深圳供应中心' },
  { agent_id: 1, node_id: 'HUB_AE_DXB', name: '迪拜交付中心' },
  { agent_id: 2, node_id: 'WH_AE_DXB', name: '阿联酋中心仓' },
  { agent_id: 3, node_id: 'WH_SA_RUH', name: '沙特中心仓' },
  { agent_id: 4, node_id: 'WH_KW_KWI', name: '科威特电商仓' },
  { agent_id: 5, node_id: 'WH_QA_DOH', name: '卡塔尔电商仓' },
  { agent_id: 6, node_id: 'WH_EG_CAI', name: '埃及备件仓' },
  { agent_id: 7, node_id: 'WH_ZA_JNB', name: '南非中心仓' },
  { agent_id: 8, node_id: 'CUSTOMS_CN', name: '中国出口报关行' },
  { agent_id: 9, node_id: 'TERMINAL_DXB', name: '杰贝阿里码头运营方' },
  { agent_id: 10, node_id: 'AIRPORT_PRD_OP', name: '珠三角空运口岸群货站运营方' },
  { agent_id: 11, node_id: 'AIRPORT_DXB_OP', name: '迪拜空港货站运营方（DXB/DWC）' },
  { agent_id: 12, node_id: 'AIRPORT_AUH_OP', name: '阿布扎比机场货站运营方' },
  { agent_id: 13, node_id: 'AIRPORT_RUH_OP', name: '利雅得机场货站运营方' },
  { agent_id: 14, node_id: 'AIRPORT_MCT_OP', name: '马斯卡特机场货站运营方' },
  { agent_id: 15, node_id: 'ATC_CN', name: '中国民航空管局（出发/时隙）' },
  { agent_id: 16, node_id: 'ATC_UAE', name: '阿联酋空管局/民航当局（到达/飞越）' },
  { agent_id: 17, node_id: 'LSP_SINOTRANS', name: '中国外运' },
  { agent_id: 18, node_id: 'LSP_CEVA', name: 'CEVA' },
  { agent_id: 19, node_id: 'LSP_CTS', name: 'CTS' },
  { agent_id: 20, node_id: 'LSP_DSV', name: 'DSV' },
  { agent_id: 21, node_id: 'LSP_ARAMEX', name: 'Aramex' },
  { agent_id: 22, node_id: 'LSP_LINDE', name: '林德' },
  { agent_id: 23, node_id: 'LSP_WANHAI', name: 'WANHAI' },
  { agent_id: 24, node_id: 'LSP_CMA', name: 'CMA' },
  { agent_id: 25, node_id: 'LSP_MSK', name: 'MSK' },
]

interface StoredInterview {
  simulation_id: string
  agent_id: number
  agent_name: string
  platform: 'reddit' | 'twitter'
  mode: string
  notice: string
  prompt: string
  response: string
  response_body: string
  source_action_count: number
  timestamp: string
}

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw) as Record<string, unknown>
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

function createHandler() {
  const interviewHistory: StoredInterview[] = []

  return async (req: IncomingMessage, res: ServerResponse) => {
    const rawUrl = req.url ?? '/'
    const path = rawUrl.split('?')[0] || '/'

    try {
      if (req.method === 'GET' && path === '/health') {
        return sendJson(res, 200, { status: 'ok' })
      }

      if (req.method === 'GET') {
        const reviewMatch = path.match(/^\/api\/profiles\/simulation\/([^/]+)\/review$/)
        if (reviewMatch) {
          const simId = decodeURIComponent(reviewMatch[1])
          if (simId !== DEFAULT_SIMULATION_ID) {
            return sendJson(res, 404, { success: false, error: `未找到仿真实例：${simId}` })
          }
          return sendJson(res, 200, {
            success: true,
            data: { agents: MOCK_AGENTS },
          })
        }
      }

      if (req.method !== 'POST') {
        return sendJson(res, 404, { success: false, error: `未知本地 mock 接口：${req.method} ${path}` })
      }

      let body: Record<string, unknown>
      try {
        body = await readJsonBody(req)
      } catch {
        return sendJson(res, 400, { success: false, error: '请求体 JSON 格式无效' })
      }

      const simId = typeof body.simulation_id === 'string' ? body.simulation_id.trim() : ''
      if (!simId) {
        return sendJson(res, 400, { success: false, error: '缺少必填参数 simulation_id' })
      }
      if (simId !== DEFAULT_SIMULATION_ID) {
        return sendJson(res, 404, { success: false, error: `未找到仿真实例：${simId}` })
      }

      if (path === '/api/simulation/env-status') {
        return sendJson(res, 200, { success: true, data: { env_alive: false } })
      }

      if (path === '/api/report/chat') {
        const reportId = typeof body.report_id === 'string' ? body.report_id.trim() : ''
        const message = typeof body.message === 'string' ? body.message.trim() : ''
        const history = Array.isArray(body.chat_history) ? body.chat_history : []
        if (!reportId || !message) {
          return sendJson(res, 400, { success: false, error: '缺少必填参数 report_id 或 message' })
        }

        await delay(200)
        const turnNumber = Math.floor(history.length / 2) + 1
        const markdown = [
          `### 推演报告分析（本地 Mock · 第 ${turnNumber} 轮）`,
          '',
          `针对问题「**${message}**」，基于报告 \`${reportId || DEFAULT_REPORT_ID}\` 与历史上下文（${history.length} 条记录），核心结论如下：`,
          '',
          '- **关键风险**：霍尔木兹海峡与红海通道受阻叠加空域绕飞，迪拜与利雅得中心仓缓冲库存面临下探风险。',
          '- **推荐方案**：优先激活 **富查伊拉湾外短驳** 与 **塞拉莱—利雅得跨境陆运**，并对 P1 非带电 SKU 保障绕飞全货机舱位。',
          '- **执行前提**：完成战争险批单核验与阿曼—沙特边境查验时窗确认，守住安全库存红线。',
          '',
          '> 说明：当前未配置 `MIROFISH_AGENT_URL`，此回复由本地 mock 中间件返回，未发起任何外部请求。',
        ].join('\n')

        return sendJson(res, 200, {
          success: true,
          data: {
            response: markdown,
            tool_calls: [
              { name: 'query_simulation_report', parameters: { report_id: reportId, query: message } },
            ],
            sources: [`${reportId}#summary`, 'oasis_round_3_consensus'],
          },
        })
      }

      if (path === '/api/simulation/interview') {
        const reportId = typeof body.report_id === 'string' ? body.report_id.trim() : ''
        const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
        const platform = body.platform
        const agentId = body.agent_id

        if (!reportId || !prompt) {
          return sendJson(res, 400, { success: false, error: '缺少必填参数 report_id 或 prompt' })
        }
        if (platform !== 'reddit' && platform !== 'twitter') {
          return sendJson(res, 400, { success: false, error: '非法 platform 参数，必须为 reddit 或 twitter' })
        }
        if (typeof agentId !== 'number' || !Number.isInteger(agentId) || agentId < 0 || agentId > 25) {
          return sendJson(res, 400, { success: false, error: 'agent_id 必须为 0..25 之间的整数' })
        }

        const agent = MOCK_AGENTS[agentId]
        await delay(250)

        const responseBody = [
          `我是 **${agent.name}**（\`${agent.node_id}\`，平台：${platform}）。`,
          `关于「${prompt}」：根据本轮存档动作，我们当前优先确认湾外改靠配额、清关单证窗口与 P1 核心订单的保供时序；在未获书面保险批单与车队时隙确认前，暂不释放常规库存配额。`,
        ].join('\n\n')

        const result: StoredInterview = {
          simulation_id: simId,
          agent_id: agent.agent_id,
          agent_name: agent.name,
          platform,
          mode: 'archived_replay',
          notice: ARCHIVED_NOTICE,
          prompt,
          response: `${ARCHIVED_NOTICE}\n\n${responseBody}`,
          response_body: responseBody,
          source_action_count: 6,
          timestamp: new Date().toISOString(),
        }
        interviewHistory.unshift(result)
        if (interviewHistory.length > 100) interviewHistory.pop()

        return sendJson(res, 200, {
          success: true,
          data: {
            result: {
              agent_id: result.agent_id,
              agent_name: result.agent_name,
              platform: result.platform,
              mode: result.mode,
              notice: result.notice,
              prompt: result.prompt,
              response: result.response,
              response_body: result.response_body,
              source_action_count: result.source_action_count,
              timestamp: result.timestamp,
            },
          },
        })
      }

      if (path === '/api/simulation/interview/history') {
        const platform = body.platform
        const agentId = body.agent_id
        const limit = typeof body.limit === 'number' && body.limit > 0 ? Math.min(body.limit, 100) : 20

        const filtered = interviewHistory
          .filter(item => item.simulation_id === simId)
          .filter(item => (platform === 'reddit' || platform === 'twitter' ? item.platform === platform : true))
          .filter(item => (typeof agentId === 'number' && Number.isInteger(agentId) ? item.agent_id === agentId : true))
          .slice(0, limit)
          .map(({ simulation_id: _ignored, ...rest }) => rest)

        return sendJson(res, 200, {
          success: true,
          data: { count: filtered.length, history: filtered },
        })
      }

      return sendJson(res, 404, { success: false, error: `未知本地 mock 接口：${path}` })
    } catch {
      return sendJson(res, 500, { success: false, error: '本地 mock 服务内部错误' })
    }
  }
}

export function mirofishMockApi(): Plugin {
  const handler = createHandler()
  return {
    name: 'mirofish-local-mock-api',
    configureServer(server) {
      server.middlewares.use('/api/mirofish', (req, res) => {
        void handler(req, res)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/mirofish', (req, res) => {
        void handler(req, res)
      })
    },
  }
}
