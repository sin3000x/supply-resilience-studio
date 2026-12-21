import { buildCompareModel, formatCostMultiplier, formatDeltaDays } from '../map/compare-model'
import { routingModes } from '../map/types'
import { pair } from '../i18n'
import { createId } from '../id'
import { multimodalDataService } from './multimodalDataService'
import { nodeScenarioBaseline } from './nodeScenarioBaseline'
import { routeTitle } from './routeDecisions'
import { anchors, computeResilience, endpointAnchor, laneLabel, lanes as defaultLanes, strategies } from './scenarioCatalog'
import type { AgentToolCall, ReferenceLane, SimulationBranch } from '../types'

const toolNames = {
  routeCompare: pair('多式联运路径对比算法', 'Multimodal Route Compare'),
  nodeResilience: pair('仓网韧性试算算法', 'Node Resilience Estimator'),
}

export function runNodeResilienceTool(
  strategyIds: string[],
  branch?: SimulationBranch,
  idPrefix = 'tool-node',
): AgentToolCall {
  const validIds = strategyIds.filter((id) => strategies.some((strategy) => strategy.id === id))
  const chosenIds = validIds.length ? validIds : ['fujairah', 'salalah']
  const chosen = strategies.filter((strategy) => chosenIds.includes(strategy.id))
  const baseline = nodeScenarioBaseline(branch)
  const res = computeResilience(chosenIds, baseline.dos, baseline.delay)

  const dubaiBefore = res.before['city:AEDXB']
  const dubaiAfter = res.after['city:AEDXB']
  const riyadhBefore = res.before['city:SARUH']
  const riyadhAfter = res.after['city:SARUH']

  return {
    id: `${idPrefix}-${createId()}`,
    tool: 'node_resilience',
    toolName: toolNames.nodeResilience,
    summary: pair(
      chosen.map((item) => item.title.zh).join(' + '),
      chosen.map((item) => item.title.en).join(' + '),
    ),
    input: {
      kind: 'node_resilience',
      strategyIds: chosenIds,
    },
    metrics: [
      {
        label: pair('韧性评分', 'Resilience'),
        value: `${res.score} → ${res.afterScore}`,
        tone: 'good',
      },
      {
        label: pair('履约 SLA', 'Service SLA'),
        value: `${res.sla}% → ${res.afterSla}%`,
        tone: 'plain',
      },
      {
        label: pair('平均延误减少', 'Delay reduction'),
        value: `-${res.delay} 天`,
        tone: 'good',
      },
      {
        label: pair('季度净 ROI', 'Quarterly ROI'),
        value: `${res.roi}%`,
        tone: res.roi < 0 ? 'critical' : 'good',
      },
    ],
    conclusion: pair(
      `启用后迪拜库存 ${dubaiBefore}→${dubaiAfter} DOS，利雅得 ${riyadhBefore}→${riyadhAfter} DOS，缺货风险变化 ${res.stockout}%。`,
      `Dubai DOS moves ${dubaiBefore}→${dubaiAfter}, Riyadh ${riyadhBefore}→${riyadhAfter}; stockout risk change ${res.stockout}%.`,
    ),
    status: 'computed',
  }
}

export function buildRouteCompareFallbackTool(
  laneId: string,
  avoid: string[],
  branch?: SimulationBranch,
  idPrefix = 'tool-route',
): AgentToolCall {
  const avoidNamesZh = avoid
    .map((id) => anchors[id]?.name.zh ?? id)
    .slice(0, 3)
    .join('、')
  const avoidNamesEn = avoid
    .map((id) => anchors[id]?.name.en ?? id)
    .slice(0, 3)
    .join(', ')
  const delayRange = branch?.delayDays
    ? `${branch.delayDays[0]}–${branch.delayDays[1]} 天`
    : avoid.length
      ? '2–5 天'
      : '0 天'
  const delayRangeEn = branch?.delayDays
    ? `${branch.delayDays[0]}–${branch.delayDays[1]}d`
    : avoid.length
      ? '2–5d'
      : '0d'

  return {
    id: `${idPrefix}-${createId()}`,
    tool: 'route_compare',
    toolName: toolNames.routeCompare,
    summary: pair(
      `${laneLabel(laneId, 'zh')}${avoid.length ? ` · 避让 ${avoidNamesZh}` : ''}`,
      `${laneLabel(laneId, 'en')}${avoid.length ? ` · avoid ${avoidNamesEn}` : ''}`,
    ),
    input: {
      kind: 'route_compare',
      laneId,
      avoid,
      modes: [...routingModes],
    },
    metrics: [
      {
        label: pair('避让节点', 'Avoided anchors'),
        value: `${avoid.length}`,
        tone: avoid.length > 0 ? 'high' : 'plain',
      },
      {
        label: pair('预计时效影响', 'Est. lead-time'),
        value: delayRange,
        tone: avoid.length > 0 ? 'high' : 'good',
      },
      {
        label: pair('推荐联运', 'Mode mix'),
        value: '海陆 / 海空',
        tone: 'plain',
      },
    ],
    conclusion: pair(
      avoid.length
        ? `当前为情景基线估算（${delayRangeEn}），可点击“实时验算”调用路由引擎核验精确绕行路线。`
        : '当前未触发避让约束，主路径维持常态运行。',
      avoid.length
        ? `Scenario baseline estimate (${delayRangeEn}); click Verify Live to query the routing engine for exact detours.`
        : 'No avoidance constraints active; baseline corridor remains open.',
    ),
    status: 'fallback',
  }
}

export async function runLiveRouteCompareTool(
  laneId: string,
  avoid: string[],
  catalog: ReferenceLane[],
  branch?: SimulationBranch,
  idPrefix = 'tool-route',
): Promise<AgentToolCall> {
  const lane =
    catalog.find((item) => item.id === laneId) ?? defaultLanes.find((item) => item.id === laneId)
  if (!lane) {
    return buildRouteCompareFallbackTool(laneId, avoid, branch, idPrefix)
  }
  const from = endpointAnchor(lane.origin)
  const to = endpointAnchor(lane.destination)

  try {
    const comparison = await multimodalDataService.compare({
      from,
      to,
      modes: [...routingModes],
      avoid,
      via: [],
    })
    const model = buildCompareModel(comparison)
    const routes = model.disruptedRoutes
    const best = [...routes].sort((a, b) => a.metrics.transitDays - b.metrics.transitDays)[0]

    if (!best) {
      return {
        ...buildRouteCompareFallbackTool(laneId, avoid, branch, idPrefix),
        status: 'live',
        conclusion: pair(
          '实时路由引擎已返回结果，但当前避让组合下无可用替代路径。',
          'Live routing returned no viable alternate route under the current avoidance set.',
        ),
      }
    }

    const bestTitle = routeTitle(best)
    return {
      id: `${idPrefix}-${createId()}`,
      tool: 'route_compare',
      toolName: toolNames.routeCompare,
      summary: pair(laneLabel(lane.id, 'zh', catalog), laneLabel(lane.id, 'en', catalog)),
      input: {
        kind: 'route_compare',
        laneId: lane.id,
        avoid,
        modes: [...routingModes],
      },
      metrics: [
        {
          label: pair('最快替代', 'Fastest alt.'),
          value: `${best.metrics.transitDays.toFixed(1)} 天`,
          tone: 'good',
        },
        {
          label: pair('时效变化', 'Lead-time delta'),
          value: formatDeltaDays(best.deltaDays, 'zh'),
          tone: (best.deltaDays ?? 0) > 5 ? 'high' : 'plain',
        },
        {
          label: pair('成本倍率', 'Cost ratio'),
          value: formatCostMultiplier(best.costMultiplier),
          tone: (best.costMultiplier ?? 1) > 1.4 ? 'high' : 'plain',
        },
        {
          label: pair('可行方案', 'Options'),
          value: `${routes.length}`,
          tone: 'plain',
        },
      ],
      conclusion: pair(
        `实时算路推荐「${bestTitle.zh}」，预计 ${best.metrics.transitDays.toFixed(1)} 天（${formatDeltaDays(best.deltaDays, 'zh')}），成本倍率 ${formatCostMultiplier(best.costMultiplier)}。`,
        `Live router recommends "${bestTitle.en}" at ${best.metrics.transitDays.toFixed(1)}d (${formatDeltaDays(best.deltaDays, 'en')}), cost ratio ${formatCostMultiplier(best.costMultiplier)}.`,
      ),
      status: 'live',
    }
  } catch {
    return buildRouteCompareFallbackTool(laneId, avoid, branch, idPrefix)
  }
}
