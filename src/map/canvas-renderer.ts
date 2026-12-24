import type { Coordinates, Language, Mode, RouteRole } from '../types'
import { airspaceStates } from './airspace-view'
import { DETOUR_OFFSET_PX, getLegStrokeStyle } from './map-config'
import { offsetPolyline, ringsLabelPoint, segmentsInsideRings, type MercatorRing } from './map-geometry'
import { bounds, latToMy, lonToMx, nearestCopyMx, spaceRings, toMercator, unwrapMxs, visibleWorldOffsets, type MapView } from './mercator'
import type { AirspaceGeometry, CompareRoute, GraphLink, GraphNode, Leg, Route, RouteMode, WorldGeometry } from './types'
import { modeTitle } from './mode-labels'
import { nodeName } from '../services/multimodalDataService'
import { routeRoleLabel } from '../services/laneRoutes'

export interface MapMarker {
  id: string
  point: Coordinates
  label: string
  short?: string
  tone?: 'critical' | 'high' | 'guarded' | 'good' | 'violet'
  kind: 'risk' | 'warehouse' | 'candidate' | 'choke' | 'hub' | 'node' | 'waypoint'
  selected?: boolean
  offset?: Coordinates
  node?: GraphNode
  hideLabel?: boolean
}
type MapLeg = Omit<Leg, 'distanceKm'> & { distanceKm?: number; schematicArrow?: boolean }
export interface MapRoute extends Omit<Route<RouteMode>, 'metrics' | 'legs'> {
  metrics?: Route['metrics']
  legs: MapLeg[]
  routeRole?: RouteRole
  catalogPathId?: string
  touchesAvoidance?: boolean
  muted?: boolean
  soft?: boolean
  uniformColor?: boolean
  compareRole?: CompareRoute['compareRole']
  emphasis?: 'context' | 'highlight' | 'focus'
  laneId?: string
  label?: string
  routeSource?: 'business' | 'system'
  routeBadge?: string
  routeBadgeDetail?: string
  colorBySource?: boolean
  laneOffsetPx?: number
  pairedFocus?: boolean
}
export interface MapHit {
  id: string
  point: Coordinates
  title: string
  marker?: MapMarker & { labelBox?: Box }
  node?: GraphNode
  route?: MapRoute
  leg?: MapLeg
  cluster?: Coordinates
  shape?: Coordinates[][]
  line?: Coordinates[]
  extent?: [number, number, number, number]
  radius?: number
  box?: Box
}
type Path = MercatorRing
type MapLink = GraphLink & { path: Path }
type Marker = MapMarker & { mx: number; my: number; pointPx: Coordinates; radius: number; count?: number; labelBox?: Box }
type PaintTokens = ReturnType<typeof readMapTokens>
type PreparedSpace = { item: AirspaceGeometry; rings: MercatorRing[] }
type PreparedRoute = { route: MapRoute; legs: { leg: MapLeg; path: Path; blocked: Path[] }[] }

export function readMapTokens(canvas: HTMLCanvasElement) {
  const css = getComputedStyle(canvas)
  const token = (name: string) => css.getPropertyValue(`--${name}`).trim()
  return {
    ocean: token('map-ocean'), land: token('map-land'), border: token('map-border'), grid: token('map-grid'),
    label: token('text'), mapLabel: token('map-label'), glass: token('map-glass'),
    baseline: token('critical-fill'), critical: token('critical') || token('critical-fill'), emphasis: token('high-fill'), accent: token('primary'), passage: token('high'),
    distribution: token('secondary') || '#64748b',
    tones: { critical: token('critical-fill'), high: token('high-fill'), guarded: token('guarded-fill'), good: token('good-fill'), violet: token('violet') },
    modes: Object.fromEntries(['sea','air','rail','road','sea-land','sea-air','local'].map(mode => [mode,token(`map-${mode}`)])) as Record<Mode,string>,
  }
}

export function prepareWorld(world: WorldGeometry | undefined) {
  return world?.features.flatMap(({ geometry }) => {
    if (!geometry) return []
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    return polygons.filter(polygon => polygon[0]?.length).map(([outline, ...holes]) => {
      const outer = bounds(unwrapMxs(outline))
      const center = (outer.minMx + outer.maxMx) / 2
      return { outer, holes: holes.map(ring => {
        const points = unwrapMxs(ring)
        const shift = Math.round(center - (points[0]?.[0] ?? center))
        return points.map(([x,y]): Coordinates => [x + shift,y])
      }) }
    })
  }) ?? []
}

export const prepareLinks = (links: GraphLink[]): MapLink[] => links.filter(link=>link.coords.length >= 2).map(link => ({...link,path:bounds(unwrapMxs(link.coords))}))
export const prepareSpaces = (spaces: AirspaceGeometry[]): PreparedSpace[] => spaces.map(item => ({ item, rings: spaceRings(item) }))
export function prepareRoutes(routes: MapRoute[], spaces: PreparedSpace[], avoided: string[]): PreparedRoute[] {
  const blockedRings = spaces.filter(({item}) => avoided.includes(item.id)).flatMap(({rings}) => rings)
  return routes.map(route => ({
    route,
    legs: route.legs.flatMap(leg => {
      if (!leg.geometry || leg.geometry.length < 2) return []
      const path = bounds(unwrapMxs(leg.geometry))
      return [{ leg, path, blocked: route.compareRole === 'baseline-affected' && leg.mode === 'air'
        ? segmentsInsideRings(path.points, blockedRings).map(bounds) : [] }]
    }),
  }))
}

interface Scene {
  view: MapView
  tokens: PaintTokens
  width: number
  height: number
  language: Language
  world: ReturnType<typeof prepareWorld>
  graph: Record<'sea'|'air'|'land'|'road', MapLink[]>
  spaces: PreparedSpace[]
  fir: PreparedSpace[]
  routes: PreparedRoute[]
  markers: MapMarker[]
  nodes: MapMarker[]
  avoided: string[]
  selected?: string
  selectedNode?: string
  hovered?: string | null
  showSpaces: boolean
  time: number
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { view, tokens, width, height, language } = scene
  const worldPx = width * view.zoom
  const halfY = height / (worldPx * 2)
  const hits: MapHit[] = []
  const project = (mx: number, my: number): Coordinates => [
    width / 2 + (mx - view.centerMx) * worldPx, height / 2 + (my - view.centerMy) * worldPx,
  ]
  function copies(path: Path) {
    if (path.maxMy < view.centerMy - halfY || path.minMy > view.centerMy + halfY) return []
    return visibleWorldOffsets(view.centerMx, view.zoom, path.minMx, path.maxMx)
  }
  function screenExtent(path: Path, shift: number): [number,number,number,number] {
    const [left,top] = project(path.minMx + shift,path.minMy)
    const [right,bottom] = project(path.maxMx + shift,path.maxMy)
    return [left,top,right,bottom]
  }
  function trace(points: Coordinates[], shift: number, close = false) {
    points.forEach(([x,y],i) => {
      const p = project(x + shift,y)
      if (i === 0) ctx.moveTo(...p)
      else ctx.lineTo(...p)
    })
    if (close) ctx.closePath()
  }
  function line(points: Coordinates[]) {
    points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
  }
  ctx.clearRect(0,0,width,height)
  ctx.fillStyle = tokens.ocean
  ctx.fillRect(0,0,width,height)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = tokens.grid
  ctx.lineWidth = .7
  ctx.setLineDash([2,5])
  ctx.beginPath()
  const step = view.zoom < 4 ? 30 : view.zoom < 20 ? 10 : 2
  for (let lon = -180; lon < 180; lon += step) {
    const x = lonToMx(lon)
    for (const shift of visibleWorldOffsets(view.centerMx,view.zoom,x,x)) {
      const [px] = project(x + shift,0)
      ctx.moveTo(px,0)
      ctx.lineTo(px,height)
    }
  }
  for (let lat = -75; lat <= 80; lat += step) {
    const [,y] = project(0,latToMy(lat))
    if (y < 0 || y > height) continue
    ctx.moveTo(0,y)
    ctx.lineTo(width,y)
  }
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = tokens.land
  ctx.strokeStyle = tokens.border
  ctx.lineWidth = .65
  ctx.beginPath()
  for (const {outer,holes} of scene.world) {
    for (const shift of copies(outer)) {
      trace(outer.points,shift,true)
      holes.forEach(hole => trace(hole,shift,true))
    }
  }
  ctx.fill('evenodd')
  ctx.stroke()

  const active = scene.routes.find(({route}) => route.routeId === scene.selected)?.route
  const states = airspaceStates(scene.avoided,active)
  const airspaceLabels: AirspaceLabel[] = []
  for (const [catalog,isFir] of [[scene.fir,true],[scene.spaces,false]] as const) {
    for (const {item,rings} of catalog) {
      const state = isFir ? undefined : states.get(item.id)
      if (!isFir && !scene.showSpaces && !state) continue
      const color = state === 'avoided' ? tokens.baseline : tokens.modes.air
      let visible = false
      ctx.beginPath()
      const shapes: Coordinates[][] = []
      for (const ring of rings) {
        for (const shift of copies(ring)) {
          visible = true
          trace(ring.points,shift,true)
          if (!isFir) shapes.push(ring.points.map(([x,y]) => project(x + shift,y)))
        }
      }
      if (!visible) continue
      const hovered = scene.hovered === item.id
      ctx.fillStyle = color
      ctx.strokeStyle = color
      ctx.globalAlpha = hovered ? .23 : state === 'avoided' ? .20 : isFir ? .025 : .09
      ctx.fill()
      ctx.globalAlpha = hovered ? .9 : state === 'avoided' ? .76 : isFir ? .26 : .42
      ctx.lineWidth = isFir ? .65 : 1.2
      ctx.setLineDash(isFir ? [] : [5,4])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
      const center = ringsLabelPoint(rings)
      if (center && (!isFir || view.zoom >= 4)) {
        const point = project(nearestCopyMx(center[0],view.centerMx),center[1])
        const title = nodeName(item,language)
        airspaceLabels.push({
          text: title,
          point,
          color: state === 'avoided' ? tokens.baseline : tokens.mapLabel,
          priority: state === 'avoided' ? 2 : isFir ? 0 : 1,
        })
        if (!isFir) hits.push({id:item.id,point,title,shape:shapes,node:{...item,type:'airspace'}})
      }
    }
  }

  for (const [layer,links] of Object.entries(scene.graph)) {
    const groups = new Map<string,{color:string;links:MapLink[];selected:boolean;hovered:boolean}>()
    for (const link of links) {
      const selected = Boolean(scene.selectedNode && (link.from === scene.selectedNode || link.to === scene.selectedNode))
      if (!selected && layer === 'air' && (link.frequency ?? 1) < (view.zoom < 2 ? 4 : view.zoom < 4 ? 2 : 1)) continue
      const id = `link:${layer}:${link.from ?? ''}:${link.to ?? ''}:${link.path.minMx}:${link.path.minMy}`
      const hovered = scene.hovered === id
      const key = `${link.mode}:${selected}:${hovered}`
      const group = groups.get(key) ?? {color:tokens.modes[link.mode],links:[],selected,hovered}
      group.links.push(link)
      groups.set(key,group)
    }
    for (const {color,links:items,selected,hovered} of [...groups.values()].sort((a,b)=>Number(a.selected || a.hovered)-Number(b.selected || b.hovered))) {
      ctx.strokeStyle = color
      ctx.globalAlpha = hovered ? .92 : selected ? .69 : layer === 'land' ? .64 : layer === 'sea' ? .34 : layer === 'road' ? .22 : .16
      ctx.lineWidth = hovered ? 2.4 : selected ? 1.65 : layer === 'land' ? 1.5 : .85
      ctx.beginPath()
      for (const {path,from,to,corridor,mode,frequency} of items) {
        const id = `link:${layer}:${from ?? ''}:${to ?? ''}:${path.minMx}:${path.minMy}`
        for (const shift of copies(path)) {
          trace(path.points,shift)
          const points = path.points.map(([x,y]) => project(x + shift,y))
          const title = [(language === 'zh' ? corridor : undefined) || modeTitle(mode,language), from && to ? `${from} → ${to}` : '', frequency].filter(Boolean).join(' · ')
          hits.push({id,point:points[0],title,line:points,extent:screenExtent(path,shift)})
        }
      }
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }

  const routeOrder = (route: MapRoute) => {
    if (route.routeSource) {
      if (route.routeId === scene.hovered) return 6
      if (route.routeId === scene.selected || route.emphasis === 'focus') return 5
      if (route.pairedFocus) return 4
      if (route.muted) return 0
      return route.routeSource === 'business' ? 3 : 2
    }
    return route.routeId === scene.selected ? 5
      : (route.emphasis === 'focus' ? 2 : 0) + (route.routeRole === 'secondary_alternate' ? 2 : route.routeRole === 'alternate' ? 1 : 0)
  }
  interface RouteBadgeCandidate {
    route: MapRoute
    badge: string
    text: string
    point: Coordinates
    color: string
    isDisrupted: boolean
    isBusiness: boolean
    priority: number
    title: string
    segLen: number
  }
  const badgeCandidates = new Map<string, RouteBadgeCandidate>()
  for (const {route,legs} of [...scene.routes].sort((a,b) => routeOrder(a.route) - routeOrder(b.route))) {
    const selected = route.routeId === scene.selected || route.emphasis === 'focus'
    const wpName = (id: string) => {
      const wp = route.waypoints.find(w => w.id === id)
      return wp ? nodeName(wp, language) : undefined
    }
    const originWp = route.waypoints.find(w => w.role === 'origin') ?? route.waypoints[0]
    const destWp = route.waypoints.find(w => w.role === 'destination') ?? route.waypoints[route.waypoints.length - 1]
    const routeLabel = route.label ?? (originWp && destWp && originWp.id !== destWp.id ? `${nodeName(originWp, language)} → ${nodeName(destWp, language)}` : undefined)
    const isDisrupted = route.compareRole === 'baseline-affected' || Boolean(route.touchesAvoidance)
    const isHovered = scene.hovered === route.routeId
    const isSourced = Boolean(route.routeSource)
    const isBusiness = route.routeSource === 'business'
    const isSystem = route.routeSource === 'system'
    const isFocusOrPaired = selected || isHovered || Boolean(route.pairedFocus)
    for (const {leg,path,blocked} of legs) {
      const style = getLegStrokeStyle(route,leg,tokens)
      const isAlt = route.routeRole === 'alternate'
      const isSecondary = route.routeRole === 'secondary_alternate'
      const isNonPrimary = isAlt || isSecondary
      const isAirLeg = leg.mode === 'air'
      const isRailLeg = leg.mode === 'rail'
      let widthPx = selected || isHovered ? 3.2 : route.emphasis === 'context' ? 1.15 : 1.7
      if (isSourced) {
        if (isBusiness) {
          widthPx = selected || isHovered ? 3.8 : route.pairedFocus ? 2.9 : route.muted ? (isDisrupted ? 2.0 : 1.5) : 2.5
        } else {
          widthPx = selected || isHovered ? 3.6 : route.pairedFocus ? 2.8 : route.muted ? (isDisrupted ? 1.8 : 1.4) : 2.3
        }
      } else {
        if (route.routeRole) widthPx += isSecondary ? -.35 : isAlt ? -.2 : .35
        if (selected || isHovered) widthPx = isNonPrimary ? 2.6 : 3.2
        if (route.soft) widthPx = selected || isHovered ? (isAirLeg ? 2.6 : 3.0) : (isAirLeg ? 1.3 : 1.45)
      }
      const sourceColor = isDisrupted
        ? tokens.critical
        : isBusiness
          ? tokens.tones.good
          : tokens.accent
      const strokeColor = route.colorBySource && isSourced
        ? sourceColor
        : isDisrupted
          ? (isSourced ? tokens.critical : tokens.baseline)
          : route.uniformColor
            ? (tokens.modes[route.mode as Mode] ?? style.color)
            : style.color
      const dash = isSourced
        ? (isDisrupted
            ? [10, 4]
            : leg.detourEstimated
              ? [2, 4.5]
              : isBusiness
                ? []
                : (route.colorBySource ? [] : style.dash))
        : route.soft
          ? (isAirLeg ? [4, 4] : isRailLeg ? [3, 3.5] : [])
          : route.routeRole ? (isSecondary ? [2, 4] : isAlt ? [6, 4] : []) : route.modeled ? [2,5] : style.dash
      const alpha = isSourced
        ? (selected || isHovered ? 1 : route.pairedFocus ? .92 : route.muted ? (isDisrupted ? .48 : .26) : isBusiness ? .92 : .88)
        : route.soft
          ? (selected || isHovered ? 1 : route.muted ? .06 : route.emphasis === 'highlight' ? (isAirLeg ? .30 : .34) : (isAirLeg ? .20 : .24))
          : (selected || isHovered ? 1 : route.muted ? .12 : route.routeRole ? (route.emphasis === 'context' ? (isSecondary ? .26 : isAlt ? .34 : .52) : isSecondary ? .45 : isAlt ? .58 : .78)
            : route.emphasis === 'context' ? .38 : .64)
      const fromLabel = wpName(leg.from) ?? leg.fromName ?? leg.from
      const toLabel = wpName(leg.to) ?? leg.toName ?? leg.to
      const legPair = `${fromLabel} → ${toLabel}`
      const sourcePrefix = isSourced
        ? `[${[
            route.routeBadge,
            isBusiness
              ? (route.routeRole ? `${language === 'zh' ? '业务' : 'Biz'}·${routeRoleLabel(route.routeRole, language)}` : (language === 'zh' ? '业务' : 'Biz'))
              : (language === 'zh' ? '系统推演' : 'System'),
          ].filter(Boolean).join(' · ')}]`
        : route.routeRole ? `[${routeRoleLabel(route.routeRole, language)}]` : undefined
      const title = [
        sourcePrefix,
        routeLabel,
        modeTitle(leg.mode,language),
        routeLabel && legPair !== routeLabel ? `(${legPair})` : (!routeLabel ? legPair : ''),
        leg.distanceKm === undefined ? null : `${Math.round(leg.distanceKm).toLocaleString(language)} km`,
      ].filter(Boolean).join(' · ')
      for (const shift of copies(path)) {
        let points = path.points.map(([x,y]) => project(x + shift,y))
        if (leg.detourEstimated) points = offsetPolyline(points,DETOUR_OFFSET_PX)
        else if (route.laneOffsetPx) points = offsetPolyline(points, route.laneOffsetPx)
        else if (isNonPrimary && !isSourced) points = offsetPolyline(points, isSecondary ? 6 : 3)
        const showCasing = isSourced
          ? (isBusiness ? (!route.muted || isDisrupted) : isFocusOrPaired)
          : (selected || isHovered)
        if (showCasing) {
          ctx.strokeStyle = tokens.glass
          ctx.lineWidth = widthPx + (isBusiness && isSourced ? (selected || isHovered ? 3.8 : route.muted ? 2.2 : 2.8) : 4)
          ctx.setLineDash([])
          ctx.globalAlpha = selected || isHovered ? .92 : isBusiness && isSourced ? (route.muted ? .45 : .72) : .85
          ctx.beginPath()
          line(points)
          ctx.stroke()
        }
        const isDistribution = Boolean(leg.schematicArrow || leg.kind === 'distribution')
        const legColor = isDistribution && !isDisrupted ? tokens.distribution : strokeColor
        ctx.strokeStyle = legColor
        ctx.setLineDash(isDistribution ? [5, 4] : dash)
        ctx.lineWidth = isDistribution ? Math.max(widthPx, 1.35) : widthPx
        ctx.globalAlpha = isDistribution
          ? (route.soft ? (selected || isHovered ? 1 : route.muted ? .06 : .48) : Math.max(alpha, selected || isHovered ? 1 : route.muted ? .14 : .65))
          : alpha
        ctx.beginPath()
        line(points)
        ctx.stroke()
        if (isDistribution && points.length >= 2) {
          const end = points[points.length - 1]
          const prev = points[points.length - 2]
          const dx = end[0] - prev[0]
          const dy = end[1] - prev[1]
          const len = Math.hypot(dx, dy)
          if (len > 1) {
            const ux = dx / len
            const uy = dy / len
            const pullback = Math.min(6, len * 0.25)
            const tipX = end[0] - ux * pullback
            const tipY = end[1] - uy * pullback
            const arrowLen = selected || isHovered ? 9 : 7.5
            const halfW = selected || isHovered ? 4.5 : 3.6
            const baseX = tipX - ux * arrowLen
            const baseY = tipY - uy * arrowLen
            const nx = -uy
            const ny = ux
            ctx.setLineDash([])
            ctx.fillStyle = legColor
            ctx.globalAlpha = isDistribution
              ? (route.soft ? (selected || isHovered ? 1 : route.muted ? .08 : .56) : Math.max(alpha, selected || isHovered ? 1 : route.muted ? .2 : .75))
              : alpha
            ctx.beginPath()
            ctx.moveTo(tipX, tipY)
            ctx.lineTo(baseX + nx * halfW, baseY + ny * halfW)
            ctx.lineTo(baseX - nx * halfW, baseY - ny * halfW)
            ctx.closePath()
            ctx.fill()
          }
        }
        const mid = polylineMidpoint(points)
        if (isSystem && !isDistribution && !route.muted && mid && mid.length >= 70) {
          const { ux, uy, point: [mx, my] } = mid
          const nx = -uy
          const ny = ux
          const chevronLen = selected || isHovered ? 5.5 : 4.2
          const halfW = selected || isHovered ? 4.2 : 3.2
          ctx.setLineDash([])
          ctx.strokeStyle = legColor
          ctx.lineWidth = selected || isHovered ? 2.1 : 1.5
          ctx.globalAlpha = Math.min(1, alpha + 0.12)
          ctx.beginPath()
          ctx.moveTo(mx - ux * chevronLen + nx * halfW, my - uy * chevronLen + ny * halfW)
          ctx.lineTo(mx + ux * chevronLen * 0.6, my + uy * chevronLen * 0.6)
          ctx.lineTo(mx - ux * chevronLen - nx * halfW, my - uy * chevronLen - ny * halfW)
          ctx.stroke()
        }
        const visibleMid = route.routeBadge && (isFocusOrPaired || !route.muted) && !isDistribution && leg.mode !== 'local'
          ? visiblePolylineMidpoint(points, width, height)
          : undefined
        if (route.routeBadge && (isFocusOrPaired || !route.muted) && visibleMid && visibleMid.length >= 90) {
          const existing = badgeCandidates.get(route.routeId)
          if (!existing || visibleMid.length > existing.segLen) {
            const showDetail = isFocusOrPaired && Boolean(route.routeBadgeDetail)
            const text = showDetail ? `${route.routeBadge} · ${route.routeBadgeDetail}` : route.routeBadge
            const priority = isHovered ? 5 : selected ? 4 : route.pairedFocus ? 3 : isBusiness ? 2 : 1
            badgeCandidates.set(route.routeId, {
              route,
              badge: route.routeBadge,
              text,
              point: visibleMid.point,
              color: isDisrupted ? tokens.critical : (route.colorBySource ? sourceColor : strokeColor),
              isDisrupted,
              isBusiness,
              priority,
              title,
              segLen: visibleMid.length,
            })
          }
        }
        if (route.modeled && route.routeRole && (selected || isHovered)) {
          ctx.setLineDash([])
          ctx.fillStyle = tokens.glass
          ctx.strokeStyle = strokeColor
          ctx.lineWidth = 1.5
          ctx.globalAlpha = 1
          for (const [px,py] of points) {
            ctx.beginPath()
            ctx.arc(px,py,3,0,Math.PI * 2)
            ctx.fill()
            ctx.stroke()
          }
        }
        hits.push({id:route.routeId,point:points[0],title,line:points,extent:screenExtent(path,shift),route,leg})
      }
      ctx.strokeStyle = tokens.baseline
      ctx.globalAlpha = 1
      ctx.lineWidth = selected ? 6 : 4
      ctx.setLineDash([5,3])
      ctx.beginPath()
      for (const segment of blocked) for (const shift of copies(segment)) trace(segment.points,shift)
      ctx.stroke()
      ctx.setLineDash([])
    }
  }
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  const cells = new Map<string,{marker:MapMarker;mx:number;my:number;count:number}>()
  const markers: Marker[] = []
  function addMarker(marker: MapMarker,mx: number,my: number,count?: number) {
    const radius = count
      ? Math.min(20,10+Math.log10(count)*4)
      : marker.kind === 'hub'
        ? 3.5
        : marker.kind === 'choke'
          ? 5.5
          : marker.kind === 'risk'
            ? 7.5
            : marker.kind === 'node' && !marker.selected
              ? 4
              : 6
    for (const shift of visibleWorldOffsets(view.centerMx,view.zoom,mx,mx)) {
      const pointPx = project(mx + shift,my)
      if (pointPx[1] > -24 && pointPx[1] < height + 24) markers.push({...marker,mx,my,pointPx,radius,count})
    }
  }
  const cellScale = worldPx / 32
  for (const marker of scene.nodes) {
    const [mx,my] = toMercator(marker.point)
    if (marker.selected || view.zoom >= 8) {
      addMarker(marker,mx,my)
      continue
    }
    const key = `${Math.floor(mx * cellScale)},${Math.floor(my * cellScale)}`
    const cell = cells.get(key) ?? {marker,mx:0,my:0,count:0}
    cell.mx += mx
    cell.my += my
    cell.count++
    cells.set(key,cell)
  }
  for (const {marker,mx,my,count} of cells.values()) addMarker(marker,mx / count,my / count,count > 1 ? count : undefined)
  for (const marker of scene.markers) addMarker(marker,...toMercator(marker.point))
  const paintOrder = [...markers].sort((a,b) =>
    Number(a.selected || a.id === scene.hovered) - Number(b.selected || b.id === scene.hovered)
    || markerPriority(a.kind) - markerPriority(b.kind),
  )
  for (const marker of paintOrder) {
    const {pointPx:[x,y],radius,count} = marker
    const highlighted = marker.selected || marker.id === scene.hovered
    const color = marker.tone ? tokens.tones[marker.tone] : marker.node?.type === 'airport' ? tokens.modes.air : marker.node?.type === 'port' ? tokens.modes.sea : tokens.accent
    ctx.fillStyle = marker.kind === 'hub' ? tokens.glass : color
    ctx.strokeStyle = marker.kind === 'hub' ? tokens.mapLabel : tokens.ocean
    ctx.lineWidth = marker.kind === 'risk' ? 1.8 : marker.kind === 'hub' ? 1.6 : 1.5
    if (marker.kind === 'risk') {
      const phase = (scene.time % 2100) / 2100
      ctx.globalAlpha = (1 - phase) * .44
      ctx.beginPath()
      ctx.arc(x,y,8 + phase * (highlighted ? 14 : 9),0,Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    if (highlighted) {
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.arc(x,y,radius+4,0,Math.PI*2)
      ctx.stroke()
      ctx.strokeStyle = marker.kind === 'hub' ? tokens.mapLabel : tokens.ocean
    }
    ctx.beginPath()
    if (marker.kind === 'warehouse') ctx.rect(x-radius,y-radius,radius*2,radius*2)
    else if (marker.kind === 'choke') {
      ctx.moveTo(x,y-radius-1)
      ctx.lineTo(x+radius+1,y)
      ctx.lineTo(x,y+radius+1)
      ctx.lineTo(x-radius-1,y)
      ctx.closePath()
    } else ctx.arc(x,y,radius,0,Math.PI * 2)
    if (marker.kind === 'candidate' && !highlighted) {
      ctx.setLineDash([2,2])
      ctx.strokeStyle = color
      ctx.stroke()
      ctx.setLineDash([])
    } else {
      ctx.fill()
      ctx.stroke()
    }
    if (marker.kind === 'risk' && !count) {
      ctx.font = '800 10px system-ui, sans-serif'
      ctx.fillStyle = '#ffffff'
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      ctx.fillText('!',x,y + 0.5)
      ctx.textBaseline = 'alphabetic'
    }
    if (count) {
      ctx.font = '700 13px system-ui, sans-serif'
      ctx.fillStyle = tokens.ocean
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      ctx.fillText(String(count),x,y)
      ctx.textBaseline = 'alphabetic'
      const title = language === 'zh' ? `${count} 个节点` : `${count} nodes`
      hits.push({id:`cluster:${marker.mx}:${marker.my}`,title,point:marker.pointPx,cluster:[marker.mx,marker.my],radius:radius+4})
    } else hits.push({id:marker.id,title:marker.label,point:marker.pointPx,marker,node:marker.node,radius:radius+5})
  }
  const occupiedBoxes = drawLabels(ctx,markers,scene,airspaceLabels)
  if (badgeCandidates.size) {
    const placedBadges: Box[] = []
    const badgeOffsets: Coordinates[] = [[0, 0], [0, -20], [0, 20], [28, 0], [-28, 0], [0, -34], [0, 34]]
    ctx.font = '700 11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const item of [...badgeCandidates.values()].sort((a, b) => b.priority - a.priority)) {
      const w = Math.max(24, ctx.measureText(item.text).width + 12)
      const h = 19
      let slot: Box | undefined
      for (const [dx, dy] of badgeOffsets) {
        const box: Box = { x: item.point[0] + dx - w / 2, y: item.point[1] + dy - h / 2, w, h }
        if (box.x < 6 || box.y < 6 || box.x + w > scene.width - 52 || box.y + h > scene.height - 44) continue
        if (!placedBadges.some((other) => overlaps(box, other)) && !occupiedBoxes.some((other) => overlaps(box, other))) {
          slot = box
          break
        }
      }
      if (!slot) continue
      placedBadges.push(slot)
      ctx.beginPath()
      ctx.roundRect(slot.x, slot.y, slot.w, slot.h, h / 2)
      if (item.isBusiness) {
        ctx.fillStyle = item.color
        ctx.fill()
        ctx.strokeStyle = tokens.glass
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.fillStyle = '#ffffff'
      } else {
        ctx.fillStyle = tokens.glass
        ctx.fill()
        ctx.strokeStyle = item.color
        ctx.lineWidth = 1.6
        ctx.stroke()
        ctx.fillStyle = item.color
      }
      ctx.fillText(item.text, slot.x + slot.w / 2, slot.y + slot.h / 2 + 0.5)
      hits.push({
        id: item.route.routeId,
        point: [slot.x + slot.w / 2, slot.y + slot.h / 2],
        title: item.title,
        route: item.route,
        box: slot,
      })
    }
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
  }
  return hits
}

interface Box { x:number; y:number; w:number; h:number }
interface AirspaceLabel { text: string; point: Coordinates; color: string; priority: number }
function overlaps(a:Box,b:Box) {
  return a.x < b.x+b.w+3 && a.x+a.w+3 > b.x && a.y < b.y+b.h+3 && a.y+a.h+3 > b.y
}
function placeGraphLabel(item: Marker, w:number, h:number, scene:Scene, placed:Box[], markerBoxes:Box[]) {
  const [x,y] = item.pointPx
  const gap = item.radius + 5
  const ring2 = gap + 15
  const offsets:Coordinates[] = [
    [gap,-gap-h/2],[-w-gap,-gap-h/2],[gap,gap-h/2],[-w-gap,gap-h/2],
    [gap,-h/2],[-w-gap,-h/2],[-w/2,-h-gap],[-w/2,gap],
    [ring2,-ring2-h/2],[-w-ring2,-ring2-h/2],[ring2,ring2-h/2],[-w-ring2,ring2-h/2],
    [-w/2,-h-ring2],[-w/2,ring2],
  ]
  if (item.offset) offsets.unshift(item.offset)
  return offsets.map(([dx,dy]) => ({x:x+dx,y:y+dy,w,h})).find(box =>
    box.x >= 4 && box.y >= 4 && box.x + w < scene.width - 52 && box.y + h < scene.height - 16 &&
    !placed.some(other => overlaps(box,other)) && !markerBoxes.some(other => overlaps(box,other)))
}
const markerPriority = (kind: MapMarker['kind']) =>
  kind === 'risk' ? 4 : kind === 'choke' ? 3 : kind === 'warehouse' || kind === 'candidate' ? 2 : kind === 'hub' ? 1 : 0
function drawLabels(ctx:CanvasRenderingContext2D, markers:Marker[], scene:Scene, airspaceLabels:AirspaceLabel[]) {
  const ordered = [...markers].reverse().filter(marker => !marker.count &&
    !(marker.hideLabel && !marker.selected && marker.id !== scene.hovered) &&
    (marker.kind !== 'node' || marker.selected || marker.id === scene.hovered || scene.view.zoom >= 3 && marker.node?.featured || scene.view.zoom >= 10))
    .sort((a,b) => Number(Boolean(b.selected || b.id === scene.hovered)) - Number(Boolean(a.selected || a.id === scene.hovered))
      || markerPriority(b.kind) - markerPriority(a.kind))
  const placed:Box[] = []
  const markerBoxes = markers.map(({pointPx:[x,y],radius}) => ({x:x-radius,y:y-radius,w:radius*2,h:radius*2}))
  ctx.textAlign = 'left'
  for (const marker of ordered.slice(0,110)) {
    const [x,y] = marker.pointPx
    const label = marker.short ?? marker.label
    const text = label.length > 38 ? label.slice(0,36)+'…' : label
    const isHub = marker.kind === 'hub'
    const isRisk = marker.kind === 'risk'
    const highlighted = Boolean(marker.selected || marker.id === scene.hovered)
    ctx.font = isHub ? '500 11.5px system-ui, sans-serif' : isRisk ? '600 12.5px system-ui, sans-serif' : '600 12px system-ui, sans-serif'
    const padLeft = isRisk ? 12 : 5
    const h = isHub ? 16 : isRisk ? 21 : 19
    const w = ctx.measureText(text).width + padLeft + 5
    const box = placeGraphLabel(marker,w,h,scene,placed,markerBoxes)
    if (!box) continue
    marker.labelBox = box
    placed.push(box)
    const toneColor = marker.tone ? scene.tokens.tones[marker.tone] : scene.tokens.accent
    const target = [Math.max(box.x,Math.min(x,box.x+box.w)),Math.max(box.y,Math.min(y,box.y+box.h))] as Coordinates
    const distance = Math.hypot(target[0]-x,target[1]-y)
    if (distance > marker.radius) {
      ctx.beginPath()
      ctx.moveTo(x+(target[0]-x)*marker.radius/distance,y+(target[1]-y)*marker.radius/distance)
      ctx.lineTo(...target)
      ctx.lineWidth = isRisk ? 1 : .75
      ctx.strokeStyle = isRisk ? toneColor : scene.tokens.mapLabel
      if (isHub) ctx.globalAlpha = .5
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    if (isRisk) {
      ctx.fillStyle = scene.tokens.glass
      ctx.beginPath()
      ctx.roundRect(box.x,box.y,box.w,box.h,5)
      ctx.fill()
      ctx.strokeStyle = toneColor
      ctx.lineWidth = highlighted ? 1.8 : 1.2
      ctx.stroke()
      ctx.fillStyle = toneColor
      ctx.fillRect(box.x + 4,box.y + 4,3,box.h - 8)
      ctx.fillStyle = scene.tokens.label
    } else if (isHub) {
      ctx.globalAlpha = .72
      ctx.fillStyle = scene.tokens.glass
      ctx.fillRect(box.x,box.y,box.w,box.h)
      ctx.globalAlpha = 1
      ctx.fillStyle = scene.tokens.mapLabel
    } else {
      ctx.fillStyle = scene.tokens.glass
      ctx.fillRect(box.x,box.y,box.w,box.h)
      ctx.fillStyle = scene.tokens.label
    }
    ctx.textBaseline = 'middle'
    ctx.fillText(text,box.x + padLeft,box.y + box.h / 2 + 0.5)
    ctx.textBaseline = 'alphabetic'
  }
  ctx.font = '600 12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  for (const item of [...airspaceLabels].sort((a,b) => b.priority - a.priority)) {
    const w = ctx.measureText(item.text).width + 8
    const h = 16
    const offsets = [0, -14, 14]
    const slot = offsets
      .map(dy => ({ x: item.point[0] - w / 2, y: item.point[1] + dy - 12, w, h, dy }))
      .find(box => box.x >= 4 && box.y >= 4 && box.x + w < scene.width - 52 && box.y + h < scene.height - 16
        && !placed.some(other => overlaps(box, other)))
    if (!slot) continue
    placed.push(slot)
    ctx.fillStyle = item.color
    ctx.fillText(item.text, item.point[0], item.point[1] + slot.dy)
  }
  return [...placed, ...markerBoxes]
}

function visiblePolylineMidpoint(points: Coordinates[], width: number, height: number): { point: Coordinates; ux: number; uy: number; length: number } | undefined {
  const minX = 36, maxX = width - 64, minY = 24, maxY = height - 50
  const inside = ([x, y]: Coordinates) => x >= minX && x <= maxX && y >= minY && y <= maxY
  const visibleSegs: { a: Coordinates; b: Coordinates; len: number }[] = []
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    if (!inside(a) && !inside(b)) continue
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len < 0.5) continue
    // Clamp segment endpoints loosely into the viewport box when one end is outside.
    let t0 = 0, t1 = 1
    if (dx !== 0) {
      const tx1 = (minX - a[0]) / dx, tx2 = (maxX - a[0]) / dx
      t0 = Math.max(t0, Math.min(tx1, tx2))
      t1 = Math.min(t1, Math.max(tx1, tx2))
    }
    if (dy !== 0) {
      const ty1 = (minY - a[1]) / dy, ty2 = (maxY - a[1]) / dy
      t0 = Math.max(t0, Math.min(ty1, ty2))
      t1 = Math.min(t1, Math.max(ty1, ty2))
    }
    if (t1 <= t0) continue
    const ca: Coordinates = [a[0] + dx * t0, a[1] + dy * t0]
    const cb: Coordinates = [a[0] + dx * t1, a[1] + dy * t1]
    const clen = Math.hypot(cb[0] - ca[0], cb[1] - ca[1])
    if (clen < 0.5) continue
    visibleSegs.push({ a: ca, b: cb, len: clen })
    total += clen
  }
  if (total < 1) return undefined
  let target = total / 2
  for (const seg of visibleSegs) {
    if (target <= seg.len) {
      const t = target / seg.len
      return {
        point: [seg.a[0] + (seg.b[0] - seg.a[0]) * t, seg.a[1] + (seg.b[1] - seg.a[1]) * t],
        ux: (seg.b[0] - seg.a[0]) / seg.len,
        uy: (seg.b[1] - seg.a[1]) / seg.len,
        length: total,
      }
    }
    target -= seg.len
  }
  const last = visibleSegs[visibleSegs.length - 1]
  return {
    point: last.b,
    ux: (last.b[0] - last.a[0]) / last.len,
    uy: (last.b[1] - last.a[1]) / last.len,
    length: total,
  }
}

function polylineMidpoint(points: Coordinates[]): { point: Coordinates; ux: number; uy: number; length: number } | undefined {
  if (points.length < 2) return undefined
  let total = 0
  const segs: number[] = []
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    segs.push(len)
    total += len
  }
  if (total < 1) return undefined
  let target = total / 2
  for (let i = 0; i < segs.length; i++) {
    const len = segs[i]
    if (target <= len && len > 0) {
      const t = target / len
      const [ax, ay] = points[i]
      const [bx, by] = points[i + 1]
      return {
        point: [ax + (bx - ax) * t, ay + (by - ay) * t],
        ux: (bx - ax) / len,
        uy: (by - ay) / len,
        length: total,
      }
    }
    target -= len
  }
  const last = points[points.length - 1]
  const prev = points[points.length - 2]
  const len = Math.hypot(last[0] - prev[0], last[1] - prev[1]) || 1
  return { point: last, ux: (last[0] - prev[0]) / len, uy: (last[1] - prev[1]) / len, length: total }
}
function pointDistance(x:number,y:number,[ax,ay]:Coordinates,[bx,by]:Coordinates) {
  const dx=bx-ax, dy=by-ay
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1)))
  return Math.hypot(x-ax-t*dx,y-ay-t*dy)
}
function inside(x:number,y:number,points:Coordinates[]) {
  let hit = false
  for (let i=0,j=points.length-1;i<points.length;j=i++) {
    const [a,b]=points[i], [c,d]=points[j]
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) hit=!hit
  }
  return hit
}
export function hitTest(hits:MapHit[], x:number,y:number,radius:number) {
  let best: MapHit | undefined
  let distance = radius
  for (let i=hits.length-1;i>=0;i--) {
    const hit=hits[i]
    const box=hit.box ?? hit.marker?.labelBox
    if (box && x>=box.x && x<=box.x+box.w && y>=box.y && y<=box.y+box.h) return hit
    if (hit.radius && Math.hypot(hit.point[0]-x,hit.point[1]-y) <= hit.radius) return hit
    if (!hit.line) continue
    if (hit.extent) {
      const [left,top,right,bottom] = hit.extent
      if (x < left-radius || x > right+radius || y < top-radius || y > bottom+radius) continue
    }
    for(let j=1;j<hit.line.length;j++) {
      const d=pointDistance(x,y,hit.line[j-1],hit.line[j])
      if (d < distance) { best=hit; distance=d }
    }
  }
  return best ?? hits.find(hit=>hit.shape?.some(ring=>inside(x,y,ring)))
}
