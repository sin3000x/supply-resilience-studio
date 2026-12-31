import type { CompareRoute } from './types'
import type { MapRoute } from './canvas-renderer'
import type { Language } from '../types'
import { routeModeTitle, transportChain } from './mode-labels'

function mapCorridorKey(route: CompareRoute): string {
  const source = route.businessMeta ? 'business' : 'system'
  const blocked =
    route.businessMeta?.availability === 'blocked' || route.compareRole === 'baseline-affected' ? '1' : '0'
  const originGatewayId = route.originGateway?.id
  const gatewayIds = new Set<string>()
  if (originGatewayId) gatewayIds.add(originGatewayId)
  const wpById = new Map(route.waypoints.map((wp) => [wp.id, wp]))
  const originWp = route.waypoints.find((wp) => wp.role === 'origin') ?? route.waypoints[0]
  const gatewayTypes = new Set([
    'port',
    'airport',
    'hub_airport',
    'ferry_port',
    'rail_origin',
    'rail_terminal',
  ])
  const coreNodes = route.nodeSequence.filter((id, idx) => {
    if (gatewayIds.has(id)) return false
    if (idx === 1 && route.nodeSequence.length >= 4) {
      const wp = wpById.get(id)
      const isGateway = wp
        ? gatewayTypes.has(wp.type)
        : /^(?:port|airport|hub_airport|ferry_port|rail-terminal|rail_origin):/.test(id)
      if (isGateway) {
        const isLocal =
          !originWp ||
          !wp ||
          (originWp.country && wp.country && originWp.country === wp.country) ||
          Math.hypot(wp.lon - originWp.lon, wp.lat - originWp.lat) < 3
        if (isLocal) return false
      }
    }
    return true
  })
  const cps = route.chokepoints.map((cp) => cp.id).join(',')
  return `${source}|${transportChain(route).key}|${blocked}|${coreNodes.join(',')}|${cps}`
}

export function groupRouteCorridors(
  mapRoutes: CompareRoute[],
  {
    focusedId,
    pairedRouteId,
    selectedId,
    hoveredRouteId,
    language,
    badgeByRouteId,
    colorBy,
    focusMode,
  }: {
    focusedId?: string
    pairedRouteId?: string
    selectedId?: string
    hoveredRouteId: string | null
    language: Language
    badgeByRouteId: ReadonlyMap<string, string>
    colorBy: 'source' | 'mode'
    focusMode: boolean
  },
) {
  const zh = language === 'zh'
  const groups = new Map<string, CompareRoute[]>()
  for (const route of mapRoutes) {
    const key = mapCorridorKey(route)
    const list = groups.get(key)
    if (list) list.push(route)
    else groups.set(key, [route])
  }
  const repByMember = new Map<string, string>()
  const membersByRep = new Map<string, string[]>()
  const merged: MapRoute[] = []
  for (const members of groups.values()) {
    // A preview must not replace the metrics of a pinned corridor member.
    const rep =
      members.find((r) => r.routeId === focusedId) ??
      members.find((r) => focusMode && r.routeId === pairedRouteId) ??
      members.find((r) => r.routeId === selectedId) ??
      members.find((r) => r.routeId === hoveredRouteId) ??
      members[0]
    const memberIds = members.map((r) => r.routeId)
    membersByRep.set(rep.routeId, memberIds)
    for (const id of memberIds) repByMember.set(id, rep.routeId)
    const isBusiness = Boolean(rep.businessMeta)
    const isFocused = Boolean(focusedId && memberIds.includes(focusedId))
    const isPaired = Boolean(focusMode && pairedRouteId && memberIds.includes(pairedRouteId) && !isFocused)
    const modeText = routeModeTitle(rep, language)
    const daysText = `${rep.metrics.transitDays.toFixed(1)}${zh ? '天' : 'd'}`
    const combinedBadge = members
      .map((r) => badgeByRouteId.get(r.routeId))
      .filter((b): b is string => Boolean(b))
      .join('/')
    merged.push({
      ...rep,
      routeSource: isBusiness ? 'business' : 'system',
      routeBadge: combinedBadge || undefined,
      routeBadgeDetail: [
        isPaired && (zh ? '对照' : 'Pair'),
        members.length > 1 ? badgeByRouteId.get(rep.routeId) : modeText,
        daysText,
      ]
        .filter(Boolean)
        .join(' '),
      colorBySource: colorBy === 'source',
      pairedFocus: isPaired,
      muted: Boolean(
        focusMode && focusedId && !isFocused && !isPaired && !memberIds.includes(hoveredRouteId ?? ''),
      ),
    })
  }
  const hoveredSet = new Set<string>()
  if (hoveredRouteId) {
    const repId = repByMember.get(hoveredRouteId) ?? hoveredRouteId
    const ids = membersByRep.get(repId)
    if (ids) ids.forEach((id) => hoveredSet.add(id))
    else hoveredSet.add(hoveredRouteId)
  }
  return {
    membersByRep,
    renderedMapRoutes: merged,
    repIdByMemberId: repByMember,
    hoveredRouteIds: hoveredSet,
  }
}
