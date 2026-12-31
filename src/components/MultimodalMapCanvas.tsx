import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Crosshair, Maximize, Minimize, Minus, Plus, X } from 'lucide-react'
import type { Coordinates, Language } from '../types'
import type { AirspaceGeometry, GraphLink, GraphNode } from '../map/types'
import { drawScene, hitTest, prepareLinks, prepareRoutes, prepareSpaces, prepareWorld, readMapTokens, type MapHit, type MapMarker, type MapRoute } from '../map/canvas-renderer'
import { GRAPH_MAX_ZOOM, GRAPH_ZOOM_INPUT, ROUTE_MAX_ZOOM } from '../map/map-config'
import { defaultView, fitRoutesToView, latToMy, toMercator, wrapUnit, type MapView } from '../map/mercator'
import { multimodalDataService, nodeName } from '../services/multimodalDataService'
import { detourTooltip } from '../map/detour-labels'
import { useMapResource } from '../hooks/useMapResource'

export type { MapHit, MapRoute }
export interface MapOverlay extends MapMarker { content?: ReactNode }
const empty: never[] = []
type LineLayers = Partial<Record<'sea'|'air'|'land'|'road',GraphLink[]>>
interface Props {
  language: Language
  height?: number | string
  responsiveFit?: boolean
  className?: string
  routes?: MapRoute[]
  markers?: MapOverlay[]
  links?: LineLayers
  nodes?: GraphNode[]
  spaces?: AirspaceGeometry[]
  airspaceName?: (id: string) => string | undefined
  fir?: AirspaceGeometry[]
  showSpaces?: boolean
  avoid?: string[]
  selectedRoute?: string
  popupRoute?: string
  onPopupClose?: () => void
  selectedNode?: string
  hoveredId?: string | null
  focus?: { point: Coordinates; zoom?: number } | null
  fitPoints?: Coordinates[]
  fitKey?: string
  children?: ReactNode
  onHit?: (hit: MapHit) => void
  onHover?: (id: string | null) => void
  renderPopup?: (hit: MapHit) => ReactNode
}

interface Pointer { point: Coordinates; initial: Coordinates }
const center = ([x,y]:Coordinates,[u,v]:Coordinates):Coordinates => [(x+u)/2,(y+v)/2]

const nodeTypes: Record<string,[string,string]> = {
  airport:['机场','Airport'], hub_airport:['航空枢纽','Airport hub'], port:['港口','Port'],
  ferry_port:['渡轮港','Ferry port'], city:['城市','City'], hub:['枢纽','Hub'],
  rail_origin:['铁路始发站','Rail terminal'], rail_border:['铁路口岸','Rail border crossing'],
  border:['边境口岸','Border crossing'], corridor:['运输走廊','Transport corridor'],
  chokepoint:['航运咽喉','Chokepoint'], airspace:['空域','Airspace'], sea_area:['海域','Sea area'],
  warehouse:['现有仓','Existing warehouse'], candidate:['备选仓网节点','Candidate warehouse node'],
}
const countryNames = {
  zh:new Intl.DisplayNames(['zh'],{type:'region'}),
  en:new Intl.DisplayNames(['en'],{type:'region'}),
}

function MapNodeDetails({node,kind,language}:{node:GraphNode;kind?:MapMarker['kind'];language:Language}) {
  const zh = language === 'zh'
  const type = nodeTypes[kind==='warehouse'||kind==='candidate'?kind:node.type]?.[zh?0:1] ?? (zh?'节点':'Node')
  const country = node.country && (/^[A-Z]{2}$/.test(node.country) ? countryNames[language].of(node.country) : node.country)
  const location = [country, `${node.lat.toFixed(2)}°, ${node.lon.toFixed(2)}°`].filter(Boolean).join(' · ')
  return <dl className="map-hover-details">
    <dt>{zh?'类型':'Type'}</dt><dd>{type}</dd>
    <dt>{node.code ? (zh?'编码':'Code') : (zh?'标识':'ID')}</dt><dd>{node.code || node.id}</dd>
    <dt>{zh?'位置':'Location'}</dt><dd>{location}</dd>
  </dl>
}

export function MultimodalMapCanvas({
  language, height=400, responsiveFit=false, className='', routes=empty, markers=empty, links, nodes=empty, spaces=empty, airspaceName, fir=empty, showSpaces=false,
  avoid=empty, selectedRoute, popupRoute, onPopupClose, selectedNode, hoveredId, focus, fitPoints, fitKey, children, onHit, onHover, renderPopup,
}:Props) {
  const zh = language === 'zh'
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const suspended = useRef(false)
  const dimensions = useRef({width:0,height:0})
  const view = useRef<MapView>({...defaultView})
  const [zoom,setZoom] = useState(1)
  const [fullscreen,setFullscreen] = useState(false)
  const [hover,setHover] = useState<{ hit:MapHit; point:Coordinates }>()
  const [popupId,setPopupId] = useState<string>()
  useEffect(()=>setPopupId(popupRoute),[popupRoute])
  const lastPicked = useRef<MapHit>(undefined)
  const hovered = useRef<string|null>(null)
  const hits = useRef<MapHit[]>([])
  const pointers = useRef(new Map<number,Pointer>())
  const didDrag = useRef(false)
  const pending = useRef(0)
  const tokens = useRef<ReturnType<typeof readMapTokens>>(undefined)
  const worldResource = useMapResource(multimodalDataService.world)
  const world = useMemo(()=>prepareWorld(worldResource?.data),[worldResource?.data])
  const preparedSpaces = useMemo(()=>prepareSpaces(spaces),[spaces])
  const preparedFir = useMemo(()=>prepareSpaces(fir),[fir])
  const preparedGraph = useMemo(()=>({
    sea:prepareLinks(links?.sea ?? empty),air:prepareLinks(links?.air ?? empty),
    land:prepareLinks(links?.land ?? empty),road:prepareLinks(links?.road ?? empty),
  }),[links?.sea,links?.air,links?.land,links?.road])
  const preparedRoutes = useMemo(()=>prepareRoutes(routes,preparedSpaces,avoid),[routes,preparedSpaces,avoid])
  const nodeMarkers = useMemo(()=>nodes.map((node):MapMarker => ({
    id:node.id, point:[node.lon,node.lat], label:nodeName(node,language),
    kind:'node', node, selected:node.id===selectedNode,
    tone:['chokepoint','airspace','sea_area'].includes(node.type)?'high':node.type.includes('rail')?'good':undefined,
  })),[nodes,language,selectedNode])

  const render = useRef<(time:number)=>void>(()=>{})
  useEffect(()=>{
    render.current = time => {
      const element = canvas.current
      if (!element || !dimensions.current.width || !dimensions.current.height || element.closest('[hidden]')) return
      const ctx = element.getContext('2d')
      if (!ctx) return
      const ratio = window.devicePixelRatio || 1
      ctx.setTransform(ratio,0,0,ratio,0,0)
      hits.current = drawScene(ctx,{
        view:view.current,tokens:tokens.current ??=readMapTokens(element),...dimensions.current, language,world,
        graph:preparedGraph,spaces:preparedSpaces,fir:preparedFir,routes:preparedRoutes,markers,nodes:nodeMarkers,
        avoided:avoid,selected:selectedRoute,selectedNode,hovered:hovered.current ?? hoveredId,showSpaces,time,
      })
    }
  })
  const invalidate = useCallback(()=>{
    if (!suspended.current && !pending.current) pending.current = requestAnimationFrame(time => {pending.current = 0; render.current(time)})
  },[])
  useEffect(invalidate, [
    invalidate, language, world, preparedGraph, preparedSpaces, preparedFir, preparedRoutes,
    markers, nodeMarkers, avoid, selectedRoute, selectedNode, hoveredId, showSpaces,
  ])
  const setView = useCallback((next:MapView)=>{
    const {width,height} = dimensions.current
    if (!width || !height) return
    const aspect = height / width
    const scale = Math.max(1,Math.min(nodes.length ? GRAPH_MAX_ZOOM : ROUTE_MAX_ZOOM,next.zoom))
    const half = Math.min(.49,aspect/scale*.5)
    view.current = {
      zoom:scale,centerMx:wrapUnit(next.centerMx),
      centerMy:Math.max(latToMy(82),half*.7,Math.min(latToMy(-76),1-half*.7,next.centerMy)),
    }
    setZoom(scale)
    invalidate()
  },[invalidate,nodes.length])
  // A new view object after a manual pan or zoom disables automatic fitting.
  const fittedView = useRef<MapView | undefined>(undefined)
  const refit = useRef<()=>void>(()=>{})
  refit.current = () => {
    const {width,height} = dimensions.current
    if (!width || !height) return
    const points = fitPoints ?? (routes.length ? routes.flatMap(route=>route.legs.flatMap(leg=>leg.geometry ?? [])) : markers.map(marker=>marker.point))
    const fitted = fitRoutesToView(points,width,height)
    setView(!responsiveFit && fitted.zoom <= defaultView.zoom ? {...fitted,centerMx:defaultView.centerMx} : fitted)
    fittedView.current = responsiveFit ? view.current : undefined
  }
  useEffect(()=>{
    const element = canvas.current!
    const measure = () => {
      const bounds = element.getBoundingClientRect()
      const width = bounds.width, height = bounds.height
      // Retain the previous viewport while hidden, including the user's pan and zoom.
      const resuming = suspended.current
      suspended.current = width === 0 || height === 0
      if (suspended.current) {
        cancelAnimationFrame(pending.current)
        pending.current = 0
        return
      }
      const initial = dimensions.current.width === 0
      const ratio = window.devicePixelRatio || 1
      const nextWidth = Math.round(width * ratio)
      const nextHeight = Math.round(height * ratio)
      const bufferChanged = element.width !== nextWidth || element.height !== nextHeight
      dimensions.current = {width,height}
      if (bufferChanged) {
        element.width = nextWidth
        element.height = nextHeight
      }
      if (initial || (bufferChanged && fittedView.current === view.current)) {
        refit.current()
        invalidate()
      } else if (bufferChanged || resuming) {
        if (pending.current) {
          cancelAnimationFrame(pending.current)
          pending.current = 0
        }
        render.current(performance.now())
      }
    }
    const sizeObserver = new ResizeObserver(measure)
    const themeObserver = new MutationObserver(()=>{ tokens.current=undefined;invalidate() })
    sizeObserver.observe(element)
    themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
    window.addEventListener('resize',measure)
    measure()
    return ()=>{
      sizeObserver.disconnect()
      themeObserver.disconnect()
      window.removeEventListener('resize',measure)
      cancelAnimationFrame(pending.current)
      pending.current=0
    }
  },[invalidate])
  const appliedFit = useRef<string>(undefined)
  const readyToFit = Boolean(fitPoints?.length)
  useEffect(()=>{
    if (fitKey && readyToFit && fitKey !== appliedFit.current) {
      appliedFit.current=fitKey
      refit.current()
    }
  },[fitKey,readyToFit])
  useEffect(()=>{
    if (!focus) return
    const [centerMx,centerMy] = toMercator(focus.point)
    setView({centerMx,centerMy,zoom:focus.zoom ?? Math.max(8,view.current.zoom)})
  },[focus,setView])
  const animate = markers.some(marker => !marker.compactWaypoint && (marker.kind === 'risk' || marker.selected || marker.id === hoveredId))
  useEffect(()=>{
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver(([entry])=>{
      if (entry.isIntersecting && !timer) timer=window.setInterval(invalidate,85)
      else if (!entry.isIntersecting) { window.clearInterval(timer); timer=0 }
    })
    let timer = 0
    observer.observe(canvas.current!)
    return ()=>{ observer.disconnect();window.clearInterval(timer) }
  },[animate,invalidate])

  const zoomAt = useCallback((factor:number,point?:Coordinates,previous?:Coordinates)=>{
    const {width,height} = dimensions.current
    if (!width || !height) return
    const [x,y] = point ?? [width/2,height/2]
    const [oldX,oldY] = previous ?? [x,y]
    const current = view.current
    const next = Math.max(1,Math.min(nodes.length ? GRAPH_MAX_ZOOM : ROUTE_MAX_ZOOM,current.zoom*factor))
    setView({
      zoom:next,centerMx:current.centerMx + (oldX-width/2)/(width*current.zoom) - (x-width/2)/(width*next),
      centerMy:current.centerMy + (oldY-height/2)/(width*current.zoom) - (y-height/2)/(width*next),
    })
  },[nodes.length,setView])
  useEffect(()=>{
    const element = canvas.current!
    const wheel = (event:WheelEvent)=>{
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const input = GRAPH_ZOOM_INPUT
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1
      const delta = event.deltaY * unit
      const strength = event.ctrlKey ? input.pinchWheelSensitivity : input.wheelSensitivity
      const magnitude = event.ctrlKey ? Math.sign(delta) * Math.pow(Math.abs(delta), input.pinchExponent) : delta
      zoomAt(Math.exp(Math.max(-input.maxWheelStep,Math.min(input.maxWheelStep,-magnitude*strength))),[event.clientX-rect.left,event.clientY-rect.top])
    }
    let gestureScale = 1
    const startGesture = (event:Event) => {
      event.preventDefault()
      gestureScale = 1
    }
    const changeGesture = (event:Event) => {
      event.preventDefault()
      const gesture = event as MouseEvent & {scale:number}
      if (!(gesture.scale > 0)) return
      const rect = element.getBoundingClientRect()
      zoomAt(gesture.scale / gestureScale,[gesture.clientX-rect.left,gesture.clientY-rect.top])
      gestureScale = gesture.scale
    }
    element.addEventListener('wheel',wheel,{passive:false})
    element.addEventListener('gesturestart',startGesture,{passive:false})
    element.addEventListener('gesturechange',changeGesture,{passive:false})
    return ()=>{
      element.removeEventListener('wheel',wheel)
      element.removeEventListener('gesturestart',startGesture)
      element.removeEventListener('gesturechange',changeGesture)
    }
  },[zoomAt])

  useEffect(()=>{
    const change = () => setFullscreen(document.fullscreenElement === frame.current)
    document.addEventListener('fullscreenchange',change)
    return ()=>document.removeEventListener('fullscreenchange',change)
  },[])
  const toggleFullscreen = () => {
    if (document.fullscreenElement === frame.current) void document.exitFullscreen()
    else if (fullscreen) setFullscreen(false)
    else if (frame.current?.requestFullscreen) void frame.current.requestFullscreen().catch(()=>setFullscreen(true))
    else setFullscreen(true)
  }
  function eventPoint(event:{clientX:number;clientY:number}):Coordinates {
    const rect = canvas.current!.getBoundingClientRect()
    return [event.clientX-rect.left,event.clientY-rect.top]
  }
  function clearHover() {
    if (hovered.current) {
      hovered.current=null
      onHover?.(null)
      invalidate()
    }
    setHover(undefined)
  }
  function pointerDown(event:PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const point=eventPoint(event)
    if (!pointers.current.size) didDrag.current=false
    pointers.current.set(event.pointerId,{point,initial:point})
    if (pointers.current.size > 1) didDrag.current=true
  }
  function pointerMove(event:PointerEvent<HTMLCanvasElement>) {
    const point = eventPoint(event)
    const tracked = pointers.current.get(event.pointerId)
    if (tracked) {
      const other = [...pointers.current].find(([id])=>id!==event.pointerId)?.[1]
      const before = tracked.point
      tracked.point = point
      if (other) {
        const oldDistance=Math.hypot(before[0]-other.point[0],before[1]-other.point[1])
        const newDistance=Math.hypot(point[0]-other.point[0],point[1]-other.point[1])
        if (oldDistance > 1 && newDistance > 1) zoomAt(newDistance/oldDistance,center(point,other.point),center(before,other.point))
      } else {
        if (!didDrag.current && Math.hypot(point[0]-tracked.initial[0],point[1]-tracked.initial[1]) < 4) return
        const previous=didDrag.current?before:tracked.initial
        didDrag.current=true
        const size=dimensions.current.width*view.current.zoom
        setView({...view.current,centerMx:view.current.centerMx-(point[0]-previous[0])/size,centerMy:view.current.centerMy-(point[1]-previous[1])/size})
      }
      clearHover()
      return
    }
    if (event.pointerType==='touch') return
    const hit=hitTest(hits.current,...point,7)
    const id=hit?.id ?? null
    if (id!==hovered.current) {
      hovered.current=id
      onHover?.(id)
      invalidate()
    }
    setHover(hit?{hit,point}:undefined)
  }
  function closePopup() {
    setPopupId(undefined)
    onPopupClose?.()
  }
  function pointerUp(event:PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.delete(event.pointerId) || didDrag.current) return
    const hit=hitTest(hits.current,...eventPoint(event),event.pointerType==='touch'?12:7)
    if (hit?.cluster) {
      setView({centerMx:hit.cluster[0],centerMy:hit.cluster[1],zoom:view.current.zoom*2.8})
      clearHover()
      return
    }
    if (hit) {
      lastPicked.current=hit
      onHit?.(hit)
    }
    if (hit) setPopupId(hit.id)
    else closePopup()
  }
  function handleKeys(event:KeyboardEvent<HTMLCanvasElement>) {
    if (event.key==='Escape') { closePopup(); if(fullscreen&&!document.fullscreenElement)setFullscreen(false); return }
    if (event.key==='+' || event.key==='=') { event.preventDefault(); zoomAt(1.8);return }
    if (event.key==='-') { event.preventDefault();zoomAt(1/1.8);return }
    const arrows:Record<string,Coordinates> = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}
    const shift=arrows[event.key]
    if (!shift) return
    event.preventDefault()
    const viewNow=view.current
    setView({...viewNow,centerMx:viewNow.centerMx+shift[0]*.08/viewNow.zoom,centerMy:viewNow.centerMy+shift[1]*.08/viewNow.zoom})
  }
  const fullscreenLabel=fullscreen?(zh?'退出全屏':'Exit full screen'):(zh?'全屏':'Full screen')
  const clicked=markers.find(marker=>marker.id===popupId)
  const lastHit=popupId===lastPicked.current?.id ? lastPicked.current : undefined
  const currentRoute=routes.find(route=>route.routeRole && route.routeId===popupId)
  const picked: MapHit | undefined=currentRoute ? {
    ...lastHit, id:currentRoute.routeId, point:lastHit?.point ?? [0,0],
    title:currentRoute.label ?? currentRoute.routeId, route:currentRoute,
  }
    : lastHit?.route?.routeRole ? undefined : lastHit
  const popup=clicked?.content ?? (picked && (!picked.marker || picked.marker.kind==='waypoint') ? renderPopup?.(picked) : undefined)
  const displayName=clicked?.label ?? currentRoute?.label ?? picked?.title
  const tooltip=hover && (!popup || hover.hit.node) ? hover : undefined
  const detour = tooltip?.hit.leg && detourTooltip(tooltip.hit.leg, language, airspaceName)
  const tooltipPosition=tooltip && (tooltip.point[1] <= dimensions.current.height/2
    ? {top:tooltip.point[1]+13}
    : {bottom:dimensions.current.height-tooltip.point[1]+13})
  return <div ref={frame} className={`multimodal-map ${fullscreen?'map-fullscreen ':''}${className}`} style={{height}}>
    <canvas ref={canvas} tabIndex={0} aria-label={zh?'交互式多式联运地图，方向键平移，加减键缩放':'Interactive multimodal map. Pan with arrows and zoom with plus or minus.'}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={event=>pointers.current.delete(event.pointerId)}
      onPointerLeave={clearHover} onKeyDown={handleKeys} onDoubleClick={event=>zoomAt(GRAPH_ZOOM_INPUT.doubleClickFactor,eventPoint(event))}/>
    <div className="map-tools">
      <button className="icon-button" title={zh?'放大':'Zoom in'} aria-label={zh?'放大':'Zoom in'} onClick={()=>zoomAt(GRAPH_ZOOM_INPUT.buttonFactor)}><Plus size={15}/></button>
      <button className="icon-button" title={zh?'缩小':'Zoom out'} aria-label={zh?'缩小':'Zoom out'} onClick={()=>zoomAt(1/GRAPH_ZOOM_INPUT.buttonFactor)}><Minus size={15}/></button>
      <button className="icon-button" title={zh?'适配视野':'Fit view'} aria-label={zh?'适配视野':'Fit view'} onClick={()=>refit.current()}><Crosshair size={15}/></button>
      <button className="icon-button" title={fullscreenLabel} aria-label={fullscreenLabel} aria-pressed={fullscreen} onClick={toggleFullscreen}>{fullscreen?<Minimize size={15}/>:<Maximize size={15}/>}</button>
      <span className="map-zoom">{zoom.toFixed(1)}×</span>
    </div>
    {tooltip&&<div className="map-hover" role="tooltip" style={{
      left:Math.min(tooltip.point[0]+12,Math.max(6,dimensions.current.width-286)),
      ...tooltipPosition,
    }}>{tooltip.hit.node
      ? <><strong>{tooltip.hit.title}</strong><MapNodeDetails node={tooltip.hit.node} kind={tooltip.hit.marker?.kind} language={language}/></>
      : <>{tooltip.hit.title}{detour && <div><strong>{detour}</strong></div>}</>}</div>}
    {popup&&<div className="map-popup"><div className="map-popup-title"><strong>{displayName}</strong><button className="icon-button" aria-label={zh?'关闭':'Close'} onClick={closePopup}><X size={14}/></button></div>{popup}</div>}
    {worldResource?.error&&<span className="map-error" role="alert">{zh?'底图加载失败':'Basemap failed to load'} · {worldResource.error}</span>}
    {children}
  </div>
}
