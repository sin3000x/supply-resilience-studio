import { useEffect, useMemo, useState } from 'react'
import { Globe2, Layers3, X } from 'lucide-react'
import { MultimodalMapCanvas, type MapRoute } from '../MultimodalMapCanvas'
import { LaneMaintenancePanel, NewLaneForm } from './LaneMaintenancePanel'
import { NodePicker } from './NodePicker'
import { atlasLayers, layerName, useGraphLayers } from './graphLayers'
import { endpointAnchor, laneLabel } from '../../data/demoScenario'
import { catalogRoutes, compareLane, geographicRoute, laneEndpoints, laneRouteNodes, representativePrimary, routeRoleLabel, withRole } from '../../services/laneRoutes'
import { laneModes } from '../../services/laneCatalogService'
import { exportLaneCatalog, saveLanes } from '../../services/laneCatalogStorage'
import { routeSignature } from '../../map/compare-model'
import { modeTitle } from '../../map/mode-labels'
import { multimodalDataService, nodeName, useMapResource } from '../../services/multimodalDataService'
import { routingModes, type GraphLayer, type GraphLink, type GraphNode } from '../../map/types'
import type { Coordinates, Language, Mode, ReferenceLane, RouteRole } from '../../types'
import { Badge } from '../ui'

const groups = ['none','all','port','airport','city','land','passage','gateway','gateway-water','gateway-air','gateway-land'] as const
type Group = typeof groups[number]
const groupNames: Record<Group,[string,string]> = {
  none:['仅线路节点','Lane hubs only'],
  all:['全部节点','All nodes'],port:['港口','Ports'],airport:['机场','Airports'],city:['城市','Cities'],
  land:['陆铁枢纽','Land and rail hubs'],passage:['咽喉与空域','Chokepoints and airspace'],
  gateway:['全部口岸','All gateways'],'gateway-water':['水运口岸','Maritime gateways'],
  'gateway-air':['航空口岸','Air gateways'],'gateway-land':['陆路口岸','Land gateways'],
}
const groupColors: Partial<Record<Group,string>> = {port:'sea',airport:'air',city:'local',land:'rail',passage:'road','gateway-water':'sea','gateway-air':'air','gateway-land':'rail'}
const nameGroup = (group:Group,lang:Language) => groupNames[group][lang==='zh'?0:1]
const matches = (node:GraphNode,group:Group) => {
  switch(group) {
    case 'none':return false
    case 'all':return true
    case 'gateway':return Boolean(node.gatewayType)
    case 'gateway-water':case 'gateway-air':case 'gateway-land':return group===`gateway-${node.gatewayType}`
    case 'port':return node.type==='ferry_port'||node.type==='port'||Boolean(node.functions?.includes('port'))
    case 'airport':return node.type==='hub_airport'||node.type==='airport'
    case 'city':return node.type==='city'||Boolean(node.functions?.includes('city'))
    case 'passage':return ['chokepoint','airspace','sea_area'].includes(node.type)
    case 'land':return !['port','airport','hub_airport','city','chokepoint','airspace','sea_area','ferry_port'].includes(node.type)
  }
}
const empty:never[]=[]

export function NetworkAtlasView({language,lanes,laneEtag,catalogLoading,onSaveLanes,avoidedAnchors,setEndpoint,toggleAvoid,openLane}:{
  language:Language; lanes:ReferenceLane[]; laneEtag:string|null; catalogLoading:boolean;
  onSaveLanes:(lanes:ReferenceLane[],etag:string|null)=>void;
  avoidedAnchors:string[]; setEndpoint:(end:'from'|'to',id:string)=>void;toggleAvoid:(id:string)=>void;openLane?:(laneId:string)=>void
}) {
  const zh=language==='zh'
  const catalog=useMapResource(multimodalDataService.nodes)
  const catalogNodes=catalog?.data??empty
  const [pickedNode,setPickedNode]=useState<GraphNode>()
  const nodes=useMemo(()=>pickedNode&&!catalogNodes.some(node=>node.id===pickedNode.id)
    ? [...catalogNodes,pickedNode]:catalogNodes,[catalogNodes,pickedNode])
  const ids=useMemo(()=>laneRouteNodes(nodes),[nodes])
  const byId=useMemo(()=>new Map(nodes.map(node=>[node.id,node])),[nodes])
  const [group,setGroup]=useState<Group>('none')
  const [major,setMajor]=useState(false)
  const [showLanes,setShowLanes]=useState(true)
  const [enabled,setEnabled]=useState<GraphLayer[]>([])
  const selectedId=pickedNode?.id
  const [selectedLaneId,setSelectedLaneId]=useState<string>()
  const [selectedRouteId,setSelectedRouteId]=useState<string>()
  const [focus,setFocus]=useState<{point:Coordinates;zoom:number}|null>(null)
  const [roleFilter,setRoleFilter]=useState<RouteRole|'all'>('primary')
  const [modeFilter,setModeFilter]=useState<Mode|'all'>('all')
  const [originFilter,setOriginFilter]=useState('')
  const [laneSearch,setLaneSearch]=useState('')
  const [layersOpen,setLayersOpen]=useState(false)
  const [addOpen,setAddOpen]=useState(false)
  const [saving,setSaving]=useState(false)
  const [saveStatus,setSaveStatus]=useState<'project'|'browser'|'conflict'|'error'>()
  useEffect(()=>{
    if(saveStatus!=='project'&&saveStatus!=='browser')return
    const timer=window.setTimeout(()=>setSaveStatus(undefined),6500)
    return ()=>window.clearTimeout(timer)
  },[saveStatus])
  const [draft,setDraft]=useState<ReferenceLane[]|null>(null)
  const working=draft??lanes
  const editorDisabled=saving||catalogLoading
  const editedLane=working.find(lane=>lane.id===selectedLaneId)
  const {from,to}=editedLane?laneEndpoints(editedLane,ids):{}
  const loadSelected=useMemo(()=>{
    if(!from||!to||!nodes.length)return undefined
    return ()=>multimodalDataService.compare({from,to,modes:routingModes,avoid:avoidedAnchors,via:[]})
  },[from,to,nodes.length,avoidedAnchors])
  const detailed=useMapResource(loadSelected)
  const endpointName=(id:string)=>{
    const node=ids.point(endpointAnchor(id))
    return node?nodeName(node,language):id
  }
  const displayLane=(lane:ReferenceLane)=>nodes.length
    ? `${endpointName(lane.origin)} → ${endpointName(lane.destination)}`
    : laneLabel(lane.id,language,working)
  const setWorking=(next:ReferenceLane[])=>{
    setDraft(next)
    setSaveStatus(undefined)
  }
  const persist=async()=>{
    if(!draft||editorDisabled)return
    setSaving(true)
    setSaveStatus(undefined)
    try {
      const saved=await saveLanes(draft,laneEtag)
      onSaveLanes(saved.lanes,saved.etag)
      setDraft(null)
      setSaveStatus(saved.storage)
    } catch(error) {
      setSaveStatus(error instanceof Error&&error.message==='conflict'?'conflict':'error')
    } finally {
      setSaving(false)
    }
  }
  const pickLane=(id:string,routeId?:string)=>{
    setSelectedLaneId(id)
    setSelectedRouteId(routeId)
    setPickedNode(undefined)
    setFocus(null)
    setShowLanes(true)
  }
  const selected=byId.get(selectedId??'')
  const linkLayers:GraphLayer[]=selected ? [
    'land', ...(matches(selected,'airport')?['air' as const]:[]),
    ...(selected.hasMarnet||selected.type==='chokepoint'?['sea' as const]:[]), ...(selected.hasRoadnet?['road' as const]:[]),
    ...(selected.type==='airspace'?['airspace' as const]:[]),
  ] : []
  const {loaded,errors,loading}=useGraphLayers([...enabled,...linkLayers.filter(layer=>!enabled.includes(layer))])
  const namedLanes=working.map(lane=>({lane,label:displayLane(lane)}))
  const originChoices=[...new Map(working.map(lane=>[laneEndpoints(lane,ids).from,endpointName(lane.origin)])).entries()]
    .sort((a,b)=>a[1].localeCompare(b[1],language))
  const loadOverview=useMemo(()=>{
    if(!nodes.length||!showLanes)return undefined
    const destinations=new Map<string,ReferenceLane>()
    for(const lane of working){
      const {from,to}=laneEndpoints(lane,ids)
      if(from===to||(originFilter&&from!==originFilter)||destinations.has(to))continue
      const eligible=Object.entries(lane.modes).some(([mode,data])=>
        (modeFilter==='all'||mode===modeFilter)&&data.paths.some(path=>roleFilter==='all'||path.role===roleFilter))
      if(eligible)destinations.set(to,lane)
    }
    return async()=>{
      let routerUnavailable=false
      const routes=(await Promise.all([...destinations.values()].map(async lane=>{
        const data=await compareLane(lane,ids).catch(()=>{
          routerUnavailable=true
          return undefined
        })
        const candidates=data?[...data.baseline,...data.alternatives,...data.landSubstitutions]:[]
        const matched=catalogRoutes(lane,ids,candidates).filter(route=>route.legs.length>0)
        const primary=representativePrimary(lane,data?.baseline??empty,matched,modeFilter)
          ??(roleFilter!=='alternate'?matched.find(route=>route.routeRole==='primary'&&(modeFilter==='all'||route.mode===modeFilter)):undefined)
        const alternate=matched.find(route=>route.routeRole==='alternate'&&geographicRoute(route)
          &&(modeFilter==='all'||route.mode===modeFilter)&&(!primary||routeSignature(route)!==routeSignature(primary)))
          ??matched.find(route=>route.routeRole==='alternate'
            &&(modeFilter==='all'||route.mode===modeFilter)&&(!primary||routeSignature(route)!==routeSignature(primary)))
        const backup=candidates.find(route=>geographicRoute(route)&&(modeFilter==='all'||route.mode===modeFilter)
          &&lane.modes[route.mode]?.paths.some(path=>path.role==='alternate')
          &&(!primary||routeSignature(route)!==routeSignature(primary)))
        return [
          ...(roleFilter!=='alternate'&&primary?[primary]:[]),
          ...(roleFilter==='primary'?[]:alternate?[alternate]:backup?[withRole(lane,backup,'alternate')]:[]),
        ]
      }))).flat()
      return {routes,routerUnavailable}
    }
  },[nodes.length,showLanes,working,ids,originFilter,modeFilter,roleFilter])
  const overview=useMapResource(loadOverview)
  const focusedRoutes=useMemo(()=>{
    if(!editedLane||!detailed)return empty
    const baseline=detailed.data?.baseline??empty
    const comparisonAlternates=[...detailed.data?.alternatives??[],...detailed.data?.landSubstitutions??[]]
    const paths=catalogRoutes(editedLane,ids,[...baseline,...comparisonAlternates])
      .filter(route=>route.legs.length>0)
    const selectedPrimary=paths.find(route=>route.routeId===selectedRouteId&&route.routeRole==='primary')
    const primary=selectedPrimary??representativePrimary(editedLane,baseline,paths)
      ??paths.find(route=>route.routeRole==='primary')
    const alternates=paths.filter(route=>route.routeRole==='alternate')
    const bestAvailable=comparisonAlternates.find(route=>geographicRoute(route)
      &&(!primary||routeSignature(route)!==routeSignature(primary)))
    return [
      ...primary?[primary]:[],
      ...alternates,
      ...(!alternates.some(geographicRoute)&&bestAvailable?[withRole(editedLane,bestAvailable,'alternate')]:[]),
    ]
  },[editedLane,ids,detailed,selectedRouteId])
  const laneLabels=new Map(namedLanes.map(({lane,label})=>[lane.id,label]))
  const visibleRoutes=editedLane?focusedRoutes:overview?.data?.routes??empty
  const existingRoutes:MapRoute[]=visibleRoutes.map(route=>({...route,label:laneLabels.get(route.laneId!),
    emphasis:editedLane?(route.routeId===selectedRouteId?'focus':route.modeled?'context':undefined):'context'}))
  const visibleLanes=new Set(visibleRoutes.map(route=>route.laneId))
  const visibleModes=laneModes.filter(mode=>visibleRoutes.some(route=>route.mode===mode||route.legs.some(leg=>leg.mode===mode)))
  const laneHubIds=new Set(working.filter(lane=>visibleLanes.has(lane.id)).flatMap(lane=>Object.values(laneEndpoints(lane,ids))))
  const fitPoints=useMemo(()=>visibleRoutes.flatMap(route=>route.legs.flatMap(leg=>leg.geometry??[])),[visibleRoutes])
  const visible=useMemo(()=>nodes.filter(node=>{
    if(node.id===selectedId)return true
    if(group==='none')return showLanes&&laneHubIds.has(node.id)
    return matches(node,group)&&(!major||node.featured)
  }),[nodes,group,major,selectedId,showLanes,laneHubIds])
  const counts=useMemo(()=>Object.fromEntries(groups.map(key=>[key,nodes.filter(node=>(!major||node.featured)&&matches(node,key)).length])),[major,nodes])
  const air=useMemo(()=>loaded.air?.flatMap(([from,to,frequency]):GraphLink[]=>{
    if(!enabled.includes('air') && from!==selectedId && to!==selectedId)return []
    const a=byId.get(from),b=byId.get(to)
    return a&&b?[{mode:'air',from,to,frequency,coords:[[a.lon,a.lat],[b.lon,b.lat]]}]:[]
  }),[loaded.air,enabled,selectedId,byId])
  const land=useMemo(()=>loaded.land?.filter(link=>enabled.includes('land')||link.from===selectedId||link.to===selectedId),[loaded.land,enabled,selectedId])
  const snapped=(layer:'sea'|'road')=>{
    const vertex=layer==='sea'?selected?.marnetVertexId:selected?.roadVertexId
    return loaded[layer]?.flatMap(link=>{
      const related=Boolean(selected && (layer==='sea' && link.passage===selected.id ||
        vertex!==undefined && (link.vertexFrom===vertex || link.vertexTo===vertex)))
      if(related)return [{...link,from:selectedId}]
      return enabled.includes(layer)?[link]:[]
    })
  }
  const sea=useMemo(()=>snapped('sea'),[loaded.sea,enabled,selected])
  const road=useMemo(()=>snapped('road'),[loaded.road,enabled,selected])
  const connections=useMemo(()=>[...air??[],...land??[]].flatMap(link=>{
    const peer=link.from===selectedId?link.to:link.to===selectedId?link.from:undefined
    const node=peer?byId.get(peer):undefined
    return node?[{node,link}]:[]
  }),[air,land,byId,selectedId])
  const exposedLaneCount=selected?working.filter(lane=>Object.values(lane.modes).some(data=>
    Object.keys(data.anchor_exposure).some(id=>ids.router(id)===selected.id))).length:0
  const peers=[...new Map(connections.map(connection=>[`${connection.node.id}:${connection.link.mode}`,connection])).values()]
  const avoid=avoidedAnchors.map(ids.router)
  const spaceVisible=enabled.includes('airspace')
  const select=(node:GraphNode,recenter=false)=>{
    setPickedNode(node)
    setSelectedLaneId(undefined)
    setSelectedRouteId(undefined)
    if(recenter)setFocus({point:[node.lon,node.lat],zoom:9})
  }
  return <section className="atlas-view" aria-label={zh?'全球航网':'Network Atlas'}>
    <div className="atlas-toolbar surface">
      <h1><Globe2 size={19}/>{zh?'全球航网':'Network Atlas'}</h1>
      <NodePicker language={language} label={zh?'搜索节点、代码或别名':'Search nodes, codes or aliases'} value={selected} onPick={node=>select(node,true)}/>
      <select value={group} onChange={event=>setGroup(event.target.value as Group)} aria-label={zh?'节点或口岸类型':'Node or gateway type'}>{groups.map(id=><option value={id} key={id}>{nameGroup(id,language)}</option>)}</select>
      <button className="button" aria-expanded={layersOpen} onClick={()=>setLayersOpen(!layersOpen)}><Layers3 size={14}/>{zh?'地图图层':'Map layers'}</button>
      {layersOpen&&<div className="atlas-layers surface">
        <label className="network-check"><input type="checkbox" checked={major} onChange={event=>setMajor(event.target.checked)}/>{zh?'仅主要枢纽':'Major hubs only'}</label>
        <label className="network-check"><input type="checkbox" checked={showLanes} onChange={event=>setShowLanes(event.target.checked)}/>{zh?'现有线路':'Existing lanes'}</label>
        {atlasLayers.map(layer=><label className="network-check" key={layer}><input type="checkbox" checked={enabled.includes(layer)} onChange={event=>setEnabled(event.target.checked?[...enabled,layer]:enabled.filter(item=>item!==layer))}/>{layerName(layer,language)}</label>)}
      </div>}
    </div>
    {group!=='none'&&<div className="atlas-legend">{groups.filter(id=>id!=='none'&&id!=='all'&&id!=='gateway').map(id=><button className="chip" key={id} aria-pressed={group===id} onClick={()=>setGroup(group===id?'none':id)}>
      <i style={{background:`var(--map-${groupColors[id]})`}}/>{nameGroup(id,language)} <span className="tnum">{counts[id]?.toLocaleString(language)}</span>
    </button>)}</div>}
    <div className="atlas-lane-tools surface">
      <div className="atlas-lane-filters">
        <select disabled={Boolean(editedLane)} value={editedLane?'all':roleFilter} aria-label={zh?'线路角色':'Route role'} onChange={event=>setRoleFilter(event.target.value as typeof roleFilter)}>
          <option value="all">{zh?'全部线路':'All routes'}</option><option value="primary">{zh?'仅主路线':'Primary only'}</option><option value="alternate">{zh?'仅备选路线':'Alternates only'}</option>
        </select>
        <select disabled={Boolean(editedLane)} value={editedLane?'all':modeFilter} aria-label={zh?'线路运输方式':'Lane mode'} onChange={event=>setModeFilter(event.target.value as typeof modeFilter)}>
          <option value="all">{zh?'全部运输方式':'All modes'}</option>{laneModes.map(mode=><option key={mode} value={mode}>{modeTitle(mode,language)}</option>)}
        </select>
        <select disabled={Boolean(editedLane)} value={editedLane?'':originFilter} aria-label={zh?'按起点筛选':'Filter by origin'} onChange={event=>setOriginFilter(event.target.value)}>
          <option value="">{zh?'全部起点':'All origins'}</option>{originChoices.map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        <input aria-label={zh?'搜索业务线路':'Search business lanes'} placeholder={zh?'搜索 OD、城市或代码':'Search OD, city or code'} value={laneSearch} onChange={event=>setLaneSearch(event.target.value)}/>
        <select className="atlas-od-select" value={editedLane?.id??''} aria-label={zh?'选择业务线路':'Select business lane'}
          onChange={event=>event.target.value?pickLane(event.target.value):setSelectedLaneId(undefined)}>
          <option value="">{zh?'选择 OD 线路':'Select an OD lane'}</option>
          {namedLanes.filter(({lane,label})=>lane.id===selectedLaneId||`${lane.id} ${label}`.toLowerCase().includes(laneSearch.trim().toLowerCase()))
            .map(({lane,label})=><option value={lane.id} key={lane.id}>{label} · {lane.id}</option>)}
        </select>
        <button className="button" aria-expanded={addOpen} disabled={editorDisabled||!nodes.length}
          onClick={()=>setAddOpen(!addOpen)}>{zh?'新增线路':'New lane'}</button>
        <button className="button" onClick={()=>exportLaneCatalog(working)} disabled={editorDisabled}>{zh?'导出 lanes.json':'Export lanes.json'}</button>
      </div>
      {addOpen&&!editorDisabled&&<NewLaneForm language={language} catalog={working} ids={ids} onAdd={lane=>{
        setWorking([...working,lane]);pickLane(lane.id);setAddOpen(false)
      }}/>}
      {(draft!==null||saveStatus)&&<div className="atlas-lane-filters">
        <button className="button primary" disabled={!draft||editorDisabled} onClick={()=>void persist()}>
          {saving?(zh?'正在保存…':'Saving…'):(zh?'保存到项目（lanes.json）':'Save to project (lanes.json)')}
        </button>
        <button className="button" disabled={!draft||editorDisabled} onClick={()=>{
          if(!lanes.some(lane=>lane.id===selectedLaneId))setSelectedLaneId(undefined)
          setSelectedRouteId(undefined)
          setDraft(null)
          setSaveStatus(undefined)
        }}>
          {zh?'重置未保存修改':'Reset unsaved changes'}
        </button>
        {saveStatus&&<span role="status" className="muted">{
          saveStatus==='project'?(zh?'已写入项目，风险洞察已更新。':'Saved to the project. Risk Intelligence is up to date.'):
          saveStatus==='browser'?(zh?'静态环境：已保存到当前浏览器。':'Static build: saved in this browser.'):
          saveStatus==='conflict'?(zh?'项目文件已被其他编辑更新。请导出草稿后重新加载。':'The project file changed. Export your draft and reload.'):
          (zh?'保存失败，草稿仍在。':'Save failed. Your draft is still available.')
        }</span>}
        {!saveStatus&&draft&&<span role="status" className="muted">{zh?'有未保存的修改':'Unsaved changes'}</span>}
      </div>}
    </div>
    <div className={`atlas-map-layout ${editedLane?'with-lane-panel':''}`}>
    <MultimodalMapCanvas language={language} className="atlas-map" nodes={visible} selectedNode={selectedId}
      routes={existingRoutes} selectedRoute={selectedRouteId} fitPoints={fitPoints} fitKey={editedLane?.id??'atlas'}
      focus={focus} avoid={avoid} showSpaces={spaceVisible||selected?.type==='airspace'}
      spaces={spaceVisible?loaded.airspace:loaded.airspace?.filter(space=>space.id===selectedId)} fir={enabled.includes('fir')?loaded.fir:undefined}
      links={editedLane?undefined:{air,land,sea,road}}
      onHit={hit=>{
        if(hit.route?.laneId){
          pickLane(hit.route.laneId,hit.route.routeId)
          return
        }
        const node=hit.marker?.node ?? byId.get(hit.id)
        if(node)select(node)
      }}
      renderPopup={hit=>{
        const route=hit.route
        const laneId=route?.laneId
        if(!route||!laneId||laneId!==selectedLaneId)return undefined
        return <>
          <div className="chip-row"><Badge tone="guarded">{routeRoleLabel(route.routeRole??'primary',language)}</Badge><Badge>{modeTitle(route.mode,language)}</Badge>
            {!route.catalogPathId&&route.routeRole==='alternate'&&<Badge>{zh?'路由候选':'Routing candidate'}</Badge>}</div>
          <p>{route.metrics ? `${Math.round(route.metrics.distanceKm).toLocaleString(language)} km · ${route.metrics.transitDays.toFixed(1)} ${zh?'天':'d'}` : (zh?'锚点示意':'Anchor schematic')}</p>
          {route.chokepoints.length>0&&<p className="map-popup-meta">{zh?'途经咽喉':'Chokepoints'}: {route.chokepoints.map(cp=>nodeName(cp,language)).join(' · ')}</p>}
          {openLane&&lanes.some(lane=>lane.id===laneId)&&<button className="button" onClick={()=>openLane(laneId)}>{zh?'在路径推演中查看':'Open in Route Lab'}</button>}
        </>
      }}>
      <div className="map-legend atlas-route-legend">
        <span><i className="legend-line neutral primary"/>{zh?'主路线（实线）':'Primary (solid)'}</span>
        {(editedLane||roleFilter!=='primary')&&<span><i className="legend-line neutral"/>{zh?'备选路线（虚线）':'Alternate (dashed)'}</span>}
        {visibleRoutes.some(route=>route.modeled)&&<span><i className="legend-ring"/>{zh?'锚点示意':'Anchor schematic'}</span>}
        {visibleModes.length>0&&<span className="legend-sep" aria-hidden="true"/>}
        {visibleModes.map(mode=><span key={mode}><i className="legend-line primary" style={{borderColor:`var(--map-${mode})`}}/>{modeTitle(mode,language)}</span>)}
      </div>
      {(editedLane?!detailed:showLanes&&!overview)&&catalog?.data&&<div className="atlas-status" role="status">{zh?'正在加载路由轨迹…':'Loading route geometry…'}</div>}
      {(catalog?.error||Object.values(errors).some(Boolean)||!catalog?.data||loading.length>0||(!editedLane&&showLanes&&overview?.data?.routerUnavailable))&&<div className="atlas-status" role="status">
        {catalog?.error??(Object.values(errors).filter(Boolean).join(' · ')||(!catalog?.data?(zh?'正在加载节点…':'Loading nodes…'):loading.length>0?loading.map(layer=>layerName(layer,language)).join(' · '):(zh?'路由服务未连接，已按目录锚点示意显示现有线路':'Router unavailable; showing catalog anchor schematics')))}
      </div>}
      {selected&&<article className="network-node-card surface" aria-label={zh?'节点详情':'Node details'}>
        <div className="map-popup-title"><strong>{nodeName(selected,language)}</strong><button className="icon-button" aria-label={zh?'关闭节点详情':'Close node details'} onClick={()=>{setPickedNode(undefined);setFocus(null)}}><X size={14}/></button></div>
        <div className="chip-row"><Badge tone="guarded">{nameGroup(groups.slice(1,6).find(id=>matches(selected,id))??'all',language)}</Badge>{selected.gatewayType&&<Badge>{nameGroup(`gateway-${selected.gatewayType}`,language)}</Badge>}<Badge>{selected.code??selected.id}</Badge></div>
        <dl>
          <div><dt>{zh?'位置':'Location'}</dt><dd>{selected.lat.toFixed(2)}°, {selected.lon.toFixed(2)}° {selected.country}</dd></div>
          {selected.routeCount!==undefined&&<div><dt>{zh?'航空航线':'Air routes'}</dt><dd>{selected.routeCount}</dd></div>}
          {selected.landDegree!==undefined&&<div><dt>{zh?'陆铁连接':'Land links'}</dt><dd>{selected.landDegree}</dd></div>}
          {selected.portTier!==undefined&&<div><dt>{zh?'港口等级':'Port tier'}</dt><dd>{selected.portTier}</dd></div>}
          {exposedLaneCount>0&&<div><dt>{zh?'暴露 OD':'Exposed OD pairs'}</dt><dd>{exposedLaneCount}</dd></div>}
          {selected.hasMarnet&&<div><dt>{zh?'航道接入':'Sea network snap'}</dt><dd>{selected.snapDistanceKm??'–'} km</dd></div>}
          {selected.hasRoadnet&&<div><dt>{zh?'公路接入':'Road network snap'}</dt><dd>{selected.roadSnapKm??'–'} km</dd></div>}
        </dl>
        <div className="chip-row atlas-actions">
          {!matches(selected,'passage')&&<><button className="button" onClick={()=>setEndpoint('from',selected.id)}>{zh?'设为起点':'Set as origin'}</button><button className="button" onClick={()=>setEndpoint('to',selected.id)}>{zh?'设为终点':'Set as destination'}</button></>}
          <button className="button" aria-pressed={avoid.includes(selected.id)} onClick={()=>toggleAvoid(ids.reference(selected.id))}>{avoid.includes(selected.id)?(zh?'移出受阻':'Remove disruption'):(zh?'加入受阻模拟':'Simulate disruption')}</button>
        </div>
        {!!selected.aliases?.length&&<p className="muted atlas-aliases">{zh?'别名':'Aliases'} · {selected.aliases.join(' / ')}</p>}
        {(peers.length>0 || sea?.some(link=>link.from===selectedId) || road?.some(link=>link.from===selectedId))&&<details open><summary>{zh?'连接':'Connections'} ({peers.length+(sea?.filter(link=>link.from===selectedId).length??0)+(road?.filter(link=>link.from===selectedId).length??0)})</summary>
          <ul className="atlas-connections">{peers.map(({node,link})=><li key={`${node.id}:${link.mode}`}><button className="text-button" onClick={()=>select(node,true)}>{nodeName(node,language)} · {node.id}</button><small>{link.distanceKm?`${link.distanceKm} km`:link.frequency??''}</small></li>)}
            {(['sea','road'] as const).flatMap(layer=>(layer==='sea'?sea:road)?.filter(link=>link.from===selectedId).map((link,i)=><li key={`${layer}-${i}`}><span>{layerName(layer,language)} · {i+1}</span><small>{link.distanceKm?Math.round(link.distanceKm)+' km':''}</small></li>)??[])}
          </ul></details>}
      </article>}
    </MultimodalMapCanvas>
    {editedLane&&<LaneMaintenancePanel key={editedLane.id} lane={editedLane} savedLane={lanes.find(lane=>lane.id===editedLane.id)} language={language} ids={ids} avoided={avoidedAnchors}
      disabled={editorDisabled} selectedRouteId={selectedRouteId}
      change={lane=>setWorking(working.map(item=>item.id===lane.id?lane:item))}
      remove={()=>{setWorking(working.filter(lane=>lane.id!==editedLane.id));setSelectedLaneId(undefined);setSelectedRouteId(undefined)}}
      close={()=>{setSelectedLaneId(undefined);setSelectedRouteId(undefined)}}
      highlight={(mode,path)=>setSelectedRouteId(`catalog:${editedLane.id}:${mode}:${path.id}`)}/>}
    </div>
  </section>
}
