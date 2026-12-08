import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { geoGraticule10, geoNaturalEarth1, geoMercator, geoPath, geoArea } from 'd3-geo'
import type { FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson'
import { Crosshair, Globe2, Minus, Plus, X } from 'lucide-react'
import world from '../data/worldGeo.json'
import type { Coordinates, Language } from '../types'
import { translator } from '../i18n'

export interface MapMarker {
  id:string; point:Coordinates; label:string; short?:string; kind:'risk'|'choke'|'warehouse'|'candidate'|'hub'|'blocked'
  tone?:'critical'|'high'|'guarded'|'good'|'muted'; selected?:boolean; content?:ReactNode; offset?:Coordinates
}
export interface MapRoute { id:string; points:Coordinates[]; kind:'context'|'highlight'|'focus'|'baseline'|'active' }
const WIDTH = 1080
const HEIGHT = 420
const collection = world as FeatureCollection<Geometry | null, {name?:string}>
// RFC 7946 exterior rings use the opposite winding from d3's small spherical polygons.
const orient = (coordinates:Polygon['coordinates']) =>
  geoArea({type:'Polygon',coordinates}) > 2*Math.PI ? coordinates.map(ring=>[...ring].reverse()) : coordinates
const countries = collection.features.flatMap((feature):Geometry[] => {
  const geometry = feature.geometry
  if (!geometry) return []
  if (geometry.type==='Polygon') return [{...geometry,coordinates:orient(geometry.coordinates)} as Polygon]
  if (geometry.type==='MultiPolygon') return [{...geometry,coordinates:geometry.coordinates.map(orient)} as MultiPolygon]
  return [geometry]
})
const landLabels = [
  [[15,51],'欧洲','EUROPE'],[[72,39],'中 亚','CENTRAL ASIA'],[[101,43],'东 亚','EAST ASIA'],
  [[24,20],'非 洲','AFRICA'],[[76,8],'印 度 洋','INDIAN OCEAN'],[[62,14],'阿拉伯海','ARABIAN SEA'],
  [[119,14],'南中国海','SOUTH CHINA SEA'],[[136,32],'太 平 洋','PACIFIC OCEAN'],
] as const
const clamp = (value:number,min:number,max:number) => Math.max(min,Math.min(max,value))

export function WorldMapCanvas({language, routes = [], markers = [], height = 412, onHover, children}:{
  language:Language;routes?:MapRoute[];markers?:MapMarker[];height?:number;onHover?:(id:string|null)=>void;children?:ReactNode
}) {
  const t = translator(language)
  const id = useId()
  const [preset,setPreset] = useState<'corridor'|'world'>('corridor')
  const [zoom,setZoom] = useState(1)
  const [pan,setPan] = useState<Coordinates>([0,0])
  const [popup,setPopup] = useState<string|null>(null)
  const drag = useRef<{client:Coordinates; pan:Coordinates}|null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const projection = useMemo(()=>preset==='world'
    ? geoNaturalEarth1().fitExtent([[12,11],[WIDTH-12,HEIGHT-16]],{type:'Sphere'})
    : geoMercator().center([73,26]).scale(455).translate([WIDTH/2,HEIGHT/2]),[preset])
  const geography = useMemo(()=>{
    const path = geoPath(projection)
    return {land:countries.map(geometry=>path(geometry)),grid:path(geoGraticule10())}
  },[projection])
  const reset = () => {setZoom(1);setPan([0,0]);setPopup(null)}
  const changeZoom = (delta:number) => setZoom(value=>clamp(value+delta,.65,4))
  const project = (point:Coordinates):Coordinates => projection(point) ?? [0,0]
  const screen = (point:Coordinates):Coordinates => [(point[0]-WIDTH/2)*zoom+WIDTH/2+pan[0],(point[1]-HEIGHT/2)*zoom+HEIGHT/2+pan[1]]
  const curve = (points:Coordinates[]) => points.map((point,index)=>{
    const [x,y]=point
    if(!index) return `M${x},${y}`
    const [px,py]=points[index-1]
    return `Q${(px+x)/2},${(py+y)/2-Math.min(34,Math.hypot(x-px,y-py)*.14)} ${x},${y}`
  }).join(' ')
  const active = markers.find(marker=>marker.id===popup)
  return <div className="world-map" style={{height}}>
    <svg ref={svg} className="map-svg" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid slice" aria-label={t('situationMap')}
      onPointerDown={event=>{
        if(event.button!==0 || (event.target as Element).closest('[data-marker]')) return
        drag.current={client:[event.clientX,event.clientY],pan}
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event=>{
        if(!drag.current || !svg.current) return
        const rect=svg.current.getBoundingClientRect()
        const scale=Math.max(rect.width/WIDTH,rect.height/HEIGHT)
        setPan([clamp(drag.current.pan[0]+(event.clientX-drag.current.client[0])/scale,-WIDTH*zoom,WIDTH*zoom),clamp(drag.current.pan[1]+(event.clientY-drag.current.client[1])/scale,-HEIGHT*zoom,HEIGHT*zoom)])
      }}
      onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}>
      <defs><radialGradient id={id} cx="52%" cy="47%" r="69%"><stop offset="0" stopColor="var(--map-glow)"/><stop offset="1" stopColor="var(--map-ocean)"/></radialGradient></defs>
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${id})`}/>
      <g transform={`translate(${WIDTH/2+pan[0]} ${HEIGHT/2+pan[1]}) scale(${zoom}) translate(${-WIDTH/2} ${-HEIGHT/2})`}>
        <path className="map-grid" d={geography.grid??undefined}/>
        {geography.land.map((path,index)=><path className="map-land" key={index} d={path??undefined}/>)}
      </g>
      {landLabels.map(([point,zh,en])=>{
        const [x,y]=screen(project([...point]))
        return <text key={en} x={x} y={y} className="map-geolabel">{language==='zh'?zh:en}</text>
      })}
      {routes.map(route=><g key={route.id}><path className={`map-route ${route.kind}`} d={curve(route.points.map(point=>screen(project(point))))}/>{route.kind==='active'&&<path className="map-route flow" d={curve(route.points.map(point=>screen(project(point))))}/>}</g>)}
      {markers.map(marker=>{
        const [mx,my]=screen(project(marker.point))
        const [dx,dy]=marker.offset??[0,0]
        const [x,y]=[mx+dx,my+dy]
        return <g key={marker.id} data-marker tabIndex={0} role="button" aria-label={marker.label} aria-pressed={popup===marker.id}
          transform={`translate(${x} ${y})`} className={`map-marker ${marker.kind} tone-${marker.tone??'muted'} ${marker.selected?'selected':''}`}
          onPointerEnter={()=>onHover?.(marker.id)} onPointerLeave={()=>onHover?.(null)} onFocus={()=>onHover?.(marker.id)} onBlur={()=>onHover?.(null)}
          onClick={()=>setPopup(popup===marker.id?null:marker.id)}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setPopup(popup===marker.id?null:marker.id)}}}>
          <circle r="14" fill="transparent"/>
          {(dx!==0||dy!==0)&&<path className="map-leader" d={`M0 0L${-dx} ${-dy}`}/>}
          {marker.kind==='risk'&&<><circle className="risk-pulse" r="12"/><circle className="marker-halo" r="9"/><circle className="marker-core" r="4.8"/></>}
          {marker.kind==='choke'&&<rect className="marker-core" x="-3.7" y="-3.7" width="7.4" height="7.4" transform="rotate(45)"/>}
          {marker.kind==='warehouse'&&<path className="marker-core" d="M0 7C-4 2-6 0-6-4a6 6 0 1 1 12 0C6 0 4 2 0 7Z"/>}
          {marker.kind==='candidate'&&<circle className="candidate-ring" r="9"/>}
          {marker.kind==='hub'&&<circle className="marker-core" r="3.9"/>}
          {marker.kind==='blocked'&&<path className="blocked-cross" d="M-5-5L5 5M5-5L-5 5"/>}
          {marker.short&&<text className="marker-label" x={marker.offset&&marker.offset[0]<0?-11:11} textAnchor={marker.offset&&marker.offset[0]<0?'end':'start'} y="3">{marker.short}</text>}
        </g>
      })}
    </svg>
    <div className="map-tools"><button className="icon-button" title={t('zoomIn')} aria-label={t('zoomIn')} onClick={()=>changeZoom(.25)}><Plus size={17}/></button><button className="icon-button" title={t('zoomOut')} aria-label={t('zoomOut')} onClick={()=>changeZoom(-.25)}><Minus size={17}/></button><button className="icon-button" title={t('reset')} aria-label={t('reset')} onClick={reset}><Crosshair size={16}/></button></div>
    <button className="button map-preset" onClick={()=>{setPreset(preset==='corridor'?'world':'corridor');reset()}}><Globe2 size={14}/>{t(preset==='corridor'?'world':'corridor')}</button>
    {children}
    {active&&<div className="map-popup"><div className="map-popup-title"><strong>{active.label}</strong><button className="icon-button" aria-label={t('close')} onClick={()=>setPopup(null)}><X size={15}/></button></div>{active.content??<span className="muted">{active.point.map(value=>value.toFixed(2)).join('°, ')}°</span>}</div>}
  </div>
}
