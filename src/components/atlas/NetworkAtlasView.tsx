import { useMemo, useState } from 'react'
import { Globe2, X } from 'lucide-react'
import { MultimodalMapCanvas } from '../MultimodalMapCanvas'
import { NodePicker } from './NodePicker'
import { atlasLayers, layerName, useGraphLayers } from './graphLayers'
import { multimodalDataService, nodeIdMap, nodeName, useMapResource } from '../../services/multimodalDataService'
import type { GraphLayer, GraphLink, GraphNode } from '../../map/types'
import type { Coordinates, Language } from '../../types'
import { Badge } from '../ui'

const groups = ['all','port','airport','city','land','passage','gateway','gateway-water','gateway-air','gateway-land'] as const
type Group = typeof groups[number]
const groupNames: Record<Group,[string,string]> = {
  all:['全部节点','All nodes'],port:['港口','Ports'],airport:['机场','Airports'],city:['城市','Cities'],
  land:['陆铁枢纽','Land and rail hubs'],passage:['咽喉与空域','Chokepoints and airspace'],
  gateway:['全部口岸','All gateways'],'gateway-water':['水运口岸','Maritime gateways'],
  'gateway-air':['航空口岸','Air gateways'],'gateway-land':['陆路口岸','Land gateways'],
}
const groupColors: Partial<Record<Group,string>> = {port:'sea',airport:'air',city:'local',land:'rail',passage:'road','gateway-water':'sea','gateway-air':'air','gateway-land':'rail'}
const nameGroup = (group:Group,lang:Language) => groupNames[group][lang==='zh'?0:1]
const matches = (node:GraphNode,group:Group) => {
  switch(group) {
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

export function NetworkAtlasView({language,avoidedAnchors,setEndpoint,toggleAvoid}:{
  language:Language; avoidedAnchors:string[]; setEndpoint:(end:'from'|'to',id:string)=>void;toggleAvoid:(id:string)=>void
}) {
  const zh=language==='zh'
  const catalog=useMapResource(multimodalDataService.nodes)
  const nodes=catalog?.data??empty
  const ids=useMemo(()=>nodeIdMap(nodes),[nodes])
  const byId=useMemo(()=>new Map(nodes.map(node=>[node.id,node])),[nodes])
  const [group,setGroup]=useState<Group>('all')
  const [major,setMajor]=useState(false)
  const [enabled,setEnabled]=useState<GraphLayer[]>([])
  const [selectedId,setSelectedId]=useState<string>()
  const [focus,setFocus]=useState<{point:Coordinates;zoom:number}|null>(null)
  const selected=byId.get(selectedId??'')
  const linkLayers:GraphLayer[]=selected ? [
    'land', ...(matches(selected,'airport')?['air' as const]:[]),
    ...(selected.hasMarnet||selected.type==='chokepoint'?['sea' as const]:[]), ...(selected.hasRoadnet?['road' as const]:[]),
    ...(selected.type==='airspace'?['airspace' as const]:[]),
  ] : []
  const {loaded,errors,loading}=useGraphLayers([...enabled,...linkLayers.filter(layer=>!enabled.includes(layer))])
  const visible=useMemo(()=>nodes.filter(node=>node.id===selectedId || (matches(node,group)&&(!major||node.featured))),[nodes,group,major,selectedId])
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
  const peers=[...new Map(connections.map(connection=>[`${connection.node.id}:${connection.link.mode}`,connection])).values()]
  const avoid=avoidedAnchors.map(ids.router)
  const spaceVisible=enabled.includes('airspace')
  const select=(node:GraphNode,recenter=false)=>{
    setSelectedId(node.id)
    if(recenter)setFocus({point:[node.lon,node.lat],zoom:9})
  }
  return <section className="atlas-view" aria-label={zh?'全球航网':'Network Atlas'}>
    <div className="atlas-toolbar surface">
      <h1><Globe2 size={19}/>{zh?'全球航网':'Network Atlas'}</h1>
      <NodePicker nodes={nodes} language={language} label={zh?'搜索节点、代码或别名':'Search nodes, codes or aliases'} value={selected} onPick={node=>select(node,true)}/>
      <select value={group} onChange={event=>setGroup(event.target.value as Group)} aria-label={zh?'节点或口岸类型':'Node or gateway type'}>{groups.map(id=><option value={id} key={id}>{nameGroup(id,language)}</option>)}</select>
      <label className="network-check"><input type="checkbox" checked={major} onChange={event=>setMajor(event.target.checked)}/>{zh?'仅主要枢纽':'Major hubs only'}</label>
      <div className="atlas-layers">{atlasLayers.map(layer=><label className="network-check" key={layer}><input type="checkbox" checked={enabled.includes(layer)} onChange={event=>setEnabled(event.target.checked?[...enabled,layer]:enabled.filter(item=>item!==layer))}/>{layerName(layer,language)}</label>)}</div>
    </div>
    <div className="atlas-legend">{groups.filter(id=>id!=='all' && id!=='gateway').map(id=><button className="chip" key={id} aria-pressed={group===id} onClick={()=>setGroup(group===id?'all':id)}>
      <i style={{background:`var(--map-${groupColors[id]})`}}/>{nameGroup(id,language)} <span className="tnum">{counts[id]?.toLocaleString(language)}</span>
    </button>)}</div>
    <MultimodalMapCanvas language={language} className="atlas-map" nodes={visible} selectedNode={selectedId} focus={focus} avoid={avoid} showSpaces={spaceVisible||selected?.type==='airspace'}
      spaces={spaceVisible?loaded.airspace:loaded.airspace?.filter(space=>space.id===selectedId)} fir={enabled.includes('fir')?loaded.fir:undefined}
      links={{air,land,sea,road}}
      onHit={hit=>{
        const node=hit.marker?.node ?? byId.get(hit.id)
        if(node)select(node)
      }}>
      {(catalog?.error||Object.keys(errors).some(layer=>errors[layer as GraphLayer])||!catalog?.data||loading.length>0)&&<div className="atlas-status" role="status">
        {catalog?.error??(Object.values(errors).filter(Boolean).join(' · ')||(!catalog?.data?(zh?'正在加载节点…':'Loading nodes…'):loading.map(layer=>layerName(layer,language)).join(' · ')))}
      </div>}
      {selected&&<article className="network-node-card surface" aria-label={zh?'节点详情':'Node details'}>
        <div className="map-popup-title"><strong>{nodeName(selected,language)}</strong><button className="icon-button" aria-label={zh?'关闭节点详情':'Close node details'} onClick={()=>{setSelectedId(undefined);setFocus(null)}}><X size={14}/></button></div>
        <div className="chip-row"><Badge tone="guarded">{nameGroup(groups.slice(1,6).find(id=>matches(selected,id))??'all',language)}</Badge>{selected.gatewayType&&<Badge>{nameGroup(`gateway-${selected.gatewayType}`,language)}</Badge>}<Badge>{selected.code??selected.id}</Badge></div>
        <dl>
          <div><dt>{zh?'位置':'Location'}</dt><dd>{selected.lat.toFixed(2)}°, {selected.lon.toFixed(2)}° {selected.country}</dd></div>
          {selected.routeCount!==undefined&&<div><dt>{zh?'航空航线':'Air routes'}</dt><dd>{selected.routeCount}</dd></div>}
          {selected.landDegree!==undefined&&<div><dt>{zh?'陆铁连接':'Land links'}</dt><dd>{selected.landDegree}</dd></div>}
          {selected.portTier!==undefined&&<div><dt>{zh?'港口等级':'Port tier'}</dt><dd>{selected.portTier}</dd></div>}
          {selected.affectedLaneCount!==undefined&&<div><dt>{zh?'暴露 OD':'Exposed OD pairs'}</dt><dd>{selected.affectedLaneCount}</dd></div>}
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
  </section>
}
