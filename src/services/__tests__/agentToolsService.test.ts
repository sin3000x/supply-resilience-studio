import { describe, expect, it } from 'vitest'
import { buildRouteCompareFallbackTool, runNodeResilienceTool } from '../agentToolsService'
import { DemoMirofishProvider } from '../mirofishSimulationService'
import { nodeScenarioBaseline } from '../nodeScenarioBaseline'
import { computeResilience, events, hormuz, mandeb } from '../scenarioCatalog'

describe('agentToolsService', () => {
  it('computes node resilience metrics matching computeResilience', () => {
    const strategyIds = ['fujairah', 'salalah']
    const baseline = nodeScenarioBaseline(undefined)
    const expected = computeResilience(strategyIds, baseline.dos, baseline.delay)

    const toolCall = runNodeResilienceTool(strategyIds)

    expect(toolCall.tool).toBe('node_resilience')
    expect(toolCall.status).toBe('computed')
    expect(toolCall.input).toEqual({ kind: 'node_resilience', strategyIds })
    expect(toolCall.metrics.map((metric) => metric.value)).toEqual([
      `${expected.score} → ${expected.afterScore}`,
      `${expected.sla}% → ${expected.afterSla}%`,
      `-${expected.delay} 天`,
      `${expected.roi}%`,
    ])
  })

  it('builds a fallback route_compare tool call structure', () => {
    const toolCall = buildRouteCompareFallbackTool('CNSNZ-AEDXB', [hormuz, mandeb])

    expect(toolCall.tool).toBe('route_compare')
    expect(toolCall.status).toBe('fallback')
    expect(toolCall.input.kind).toBe('route_compare')
    if (toolCall.input.kind === 'route_compare') {
      expect(toolCall.input.laneId).toBe('CNSNZ-AEDXB')
      expect(toolCall.input.avoid).toEqual([hormuz, mandeb])
    }
    expect(toolCall.metrics.length).toBeGreaterThanOrEqual(3)
  })

  it('attaches toolCalls to OASIS simulation posts and agent interviews', async () => {
    const provider = new DemoMirofishProvider()
    const personas = await provider.getAgentPersonas()
    const result = await provider.runSimulation({ events: events.slice(0, 2), personas })

    const postsWithTools = result.oasis?.posts.filter((post) => post.toolCalls?.length) ?? []
    expect(postsWithTools.length).toBeGreaterThan(0)
    expect(postsWithTools.some((post) => post.toolCalls?.some((tc) => tc.tool === 'route_compare'))).toBe(true)
    expect(postsWithTools.some((post) => post.toolCalls?.some((tc) => tc.tool === 'node_resilience'))).toBe(true)

    const routeAgentId = personas.find((p) => p.entityId === 'LSP_SEA_MAIN')?.entityId ?? personas[0]?.entityId
    const nodeAgentId = personas.find((p) => p.entityId === 'WH_UAE_DXB')?.entityId ?? personas[Math.min(1, personas.length - 1)]?.entityId
    expect(routeAgentId).toBeDefined()
    expect(nodeAgentId).toBeDefined()

    const routeInterview = await provider.interrogateAgent(result.sessionId, routeAgentId!, '如何绕行改靠？')
    expect(routeInterview.toolCall?.tool).toBe('route_compare')

    const nodeInterview = await provider.interrogateAgent(result.sessionId, nodeAgentId!, '塞拉莱前置仓 ROI 如何？')
    expect(nodeInterview.toolCall?.tool).toBe('node_resilience')
  })
})
