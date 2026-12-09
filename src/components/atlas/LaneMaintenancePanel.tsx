import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { anchors, endpointAnchor, laneLabel } from '../../data/demoScenario'
import { modeTitle } from '../../map/mode-labels'
import { routeSignature } from '../../map/compare-model'
import { routingModes, type GraphNode, type Route } from '../../map/types'
import { laneModes, recomputeAnchorExposure } from '../../services/laneCatalogService'
import { candidateAnchors, laneEndpoints, laneRouteNodes, routeRoleLabel } from '../../services/laneRoutes'
import { multimodalDataService, nodeName, useMapResource } from '../../services/multimodalDataService'
import type { Language, Mode, ReferenceLane, ReferencePath, RouteRole } from '../../types'
import { NodePicker } from './NodePicker'

type LaneNodes = ReturnType<typeof laneRouteNodes>

export function NewLaneForm({ language, nodes, catalog, ids, onAdd }: {
  language: Language; nodes: GraphNode[]; catalog: ReferenceLane[]; ids: LaneNodes; onAdd: (lane: ReferenceLane) => void
}) {
  const zh = language === 'zh'
  const [from, setFrom] = useState<GraphNode>()
  const [to, setTo] = useState<GraphNode>()
  const [mode, setMode] = useState<Mode>('sea')
  const duplicate = catalog.some(lane => {
    const ends = laneEndpoints(lane, ids)
    return ends.from === from?.id && ends.to === to?.id
  })
  return <form className="atlas-new-lane" onSubmit={event => {
    event.preventDefault()
    if (!from || !to || from.id === to.id || duplicate) return
    const base = `${from.id}-${to.id}`
    let id = base
    let suffix = 2
    while (catalog.some(lane => lane.id === id)) id = `${base}.${suffix++}`
    const origin = ids.reference(from.id)
    const destination = ids.reference(to.id)
    const paths: ReferencePath[] = [{ id: `${id}.${mode}.1`, role: 'primary', anchors: [origin, destination] }]
    onAdd({ id, origin, destination, basis: 'reference',
      modes: { [mode]: { confidence: 'low', paths, anchor_exposure: recomputeAnchorExposure(paths) } } })
  }}>
    <NodePicker nodes={nodes} language={language} label={zh?'选择起点':'Choose origin'} value={from} onPick={setFrom}/>
    <NodePicker nodes={nodes} language={language} label={zh?'选择终点':'Choose destination'} value={to} onPick={setTo}/>
    <select value={mode} onChange={event=>setMode(event.target.value as Mode)} aria-label={zh?'运输方式':'Transport mode'}>
      {laneModes.map(id=><option value={id} key={id}>{modeTitle(id,language)}</option>)}
    </select>
    <button type="submit" className="button primary" disabled={!from||!to||from.id===to.id||duplicate}>{zh?'新增 OD':'Create OD'}</button>
    {duplicate&&<small role="status">{zh?'该起终点已存在。':'This OD pair already exists.'}</small>}
  </form>
}

export function LaneMaintenancePanel({ lane, savedLane, language, nodes, ids, avoided, change, remove, close, highlight, disabled, selectedRouteId }: {
  lane: ReferenceLane; savedLane?: ReferenceLane; language: Language; nodes: GraphNode[]; ids: LaneNodes; avoided: string[]
  change: (lane: ReferenceLane) => void; remove: () => void; close: () => void
  highlight: (mode: Mode, path: ReferencePath) => void; disabled: boolean; selectedRouteId?: string
}) {
  const zh = language === 'zh'
  const [mode, setMode] = useState<Mode>('sea')
  const [showCandidates, setShowCandidates] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [notice, setNotice] = useState('')
  const { from, to } = laneEndpoints(lane, ids)
  const isEndpoint = (id: string | undefined) => id !== undefined && [from,to].includes(ids.router(id))
  const compare = useMemo(() => showCandidates && from !== to
    ? () => multimodalDataService.compare({ from, to, modes: routingModes, avoid: avoided, via: [] })
    : undefined, [showCandidates, from, to, avoided])
  const comparison = useMapResource(compare)
  const candidates = [...new Map([
    ...comparison?.data?.baseline ?? [],
    ...comparison?.data?.alternatives ?? [],
    ...comparison?.data?.landSubstitutions ?? [],
  ].map(route => [routeSignature(route), route])).values()]
  const setPaths = (mode: Mode, paths: ReferencePath[]) => {
    change({ ...lane, modes: { ...lane.modes, [mode]: {
      confidence: lane.modes[mode]?.confidence ?? 'low', paths, anchor_exposure: recomputeAnchorExposure(paths),
    } } })
  }
  const addPath = (mode: Mode, role: RouteRole, route?: Route) => {
    const paths = lane.modes[mode]?.paths ?? []
    const stops = route ? candidateAnchors(route, ids) : [...new Set([endpointAnchor(lane.origin), endpointAnchor(lane.destination)])]
    if (route && paths.some(path=>path.anchors.map(ids.router).join('|')===stops.map(ids.router).join('|'))) {
      setNotice(zh?'该候选的锚点顺序已存在，可直接切换现有路径的角色。':'A path with these ordered anchors already exists. You can switch its role in the list.')
      return
    }
    let index = 1
    while ([...paths, ...savedLane?.modes[mode]?.paths ?? []].some(path => path.id === `${lane.id}.${mode}.${index}`)) index++
    const path = { id: `${lane.id}.${mode}.${index}`, role, anchors: stops }
    setPaths(mode, [...paths, path])
    setNotice(zh?'路径已加入草稿。':'Path added to the draft.')
    highlight(mode, path)
  }
  const anchorName = (id: string) => Object.hasOwn(anchors,id) ? anchors[id].name[language] : ids.point(id) ? nodeName(ids.point(id)!,language) : id
  return <aside className="lane-maintenance surface" aria-label={zh?'线路审查与维护':'Lane review and maintenance'}>
    <header className="map-popup-title">
      <h2>{zh?'线路审查与维护':'Lane review and maintenance'}</h2>
      <button type="button" className="icon-button" aria-label={zh?'关闭维护面板':'Close maintenance panel'} onClick={close}><X size={16}/></button>
    </header>
    <strong>{laneLabel(lane.id, language, [lane])}</strong>
    <small className="muted">{lane.id}</small>
    <fieldset disabled={disabled} className="lane-controls">
      <label>{zh?'核验状态':'Verification'} <select value={lane.basis}
        onChange={event=>change({...lane,basis:event.target.value as ReferenceLane['basis']})}>
        <option value="verified">{zh?'已核验':'Verified'}</option><option value="reference">{zh?'参考':'Reference'}</option>
      </select></label>
      <div className="chip-row">
        <select aria-label={zh?'新路径运输方式':'New path transport mode'} value={mode} onChange={event=>setMode(event.target.value as Mode)}>
          {laneModes.map(id=><option key={id} value={id}>{modeTitle(id,language)}</option>)}
        </select>
        <button className="button" onClick={()=>addPath(mode,'primary')}>{zh?'启用新主路线':'Enable new primary'}</button>
        <button className="button" onClick={()=>addPath(mode,'alternate')}>{zh?'启用新备选':'Enable new alternate'}</button>
      </div>
      {Object.entries(lane.modes).map(([key,data])=>{
        const mode=key as Mode
        return <section key={key} className="lane-mode">
          <h3>{modeTitle(mode,language)} <span className="muted">· {data.paths.length}</span></h3>
          {data.paths.map(path=>{
            const update=(updated:ReferencePath)=>setPaths(mode,data.paths.map(item=>item.id===path.id?updated:item))
            const nextRole=path.role==='primary'?'alternate':'primary'
            const isSelected=selectedRouteId===`catalog:${lane.id}:${mode}:${path.id}`
            return <details key={path.id} className={`lane-path ${isSelected?'selected':''}`}>
              <summary onClick={()=>highlight(mode,path)}>
                <i className={`legend-line ${path.role}`} style={{borderColor:`var(--map-${mode})`}}/>{routeRoleLabel(path.role,language)} <span className="muted">{path.id}</span>
              </summary>
              <div className="chip-row">
                <button className="button" onClick={()=>update({...path,role:nextRole})}>
                  {zh?`设为${routeRoleLabel(nextRole,language)}`:`Set as ${routeRoleLabel(nextRole,language).toLowerCase()}`}
                </button>
                <button className="button" disabled={data.paths.length===1}
                  onClick={()=>setPaths(mode,data.paths.filter(item=>item.id!==path.id))}>{zh?'删除路径':'Delete path'}</button>
              </div>
              {data.paths.length===1&&<small className="muted">{zh?'此运输方式至少保留一条路径。':'Keep at least one path for this mode.'}</small>}
              <ol className="lane-anchors">{path.anchors.map((id,index)=>{
                const move=(step: number)=>{
                  const updated=[...path.anchors]
                  updated[index] = path.anchors[index + step]
                  updated[index + step] = id
                  update({...path,anchors:updated})
                }
                return <li key={`${id}-${index}`}><span title={id}>{anchorName(id)}</span>
                  <button className="icon-button mini" aria-label={zh?'上移锚点':'Move anchor up'} disabled={index===0||isEndpoint(id)||isEndpoint(path.anchors[index-1])} onClick={()=>move(-1)}>↑</button>
                  <button className="icon-button mini" aria-label={zh?'下移锚点':'Move anchor down'} disabled={index===path.anchors.length-1||isEndpoint(id)||isEndpoint(path.anchors[index+1])} onClick={()=>move(1)}>↓</button>
                  <button className="icon-button mini" aria-label={zh?'移除锚点':'Remove anchor'} disabled={path.anchors.length===1||isEndpoint(id)}
                    onClick={()=>update({...path,anchors:path.anchors.filter((_,i)=>i!==index)})}>×</button>
                </li>
              })}</ol>
              <NodePicker nodes={nodes} language={language} label={zh?'添加途经锚点':'Add an anchor'} onPick={node=>{
                const id=ids.reference(node.id)
                if(path.anchors.some(anchor=>ids.router(anchor)===node.id))return
                const anchors=[...path.anchors]
                const destination=anchors.findIndex(anchor=>ids.router(anchor)===to)
                anchors.splice(destination<0?anchors.length:destination,0,id)
                update({...path,anchors})
              }}/>
            </details>
          })}
          {savedLane?.modes[mode]?.paths.filter(path=>!data.paths.some(item=>item.id===path.id)).map(path=>
            <button key={path.id} className="button lane-restore" onClick={()=>setPaths(mode,[...data.paths,path])}>
              {zh?'重新启用':'Restore'} · {path.id}
            </button>)}
        </section>
      })}
      <details onToggle={event=>setShowCandidates(event.currentTarget.open)}>
        <summary>{zh?'路网候选路径':'Network candidates'}</summary>
        {compare&&!comparison&&<p role="status">{zh?'正在加载候选路径…':'Loading candidates…'}</p>}
        {comparison?.error&&<p role="status">{zh?'候选路径加载失败。':'Candidates could not load.'}</p>}
        {(!compare||comparison?.data)&&!candidates.length&&<p className="muted">{zh?'此 OD 暂无候选路径。':'No candidates for this OD.'}</p>}
        <ul className="lane-candidates">{candidates.map(route=><li key={routeSignature(route)}>
          <strong>{modeTitle(route.mode,language)} · {route.metrics.distanceKm.toLocaleString(language)} km</strong>
          <small>{route.metrics.transitDays.toFixed(1)} {zh?'天':'d'}{route.modeled?(zh?' · 估算':' · Estimated'):''} · {candidateAnchors(route,ids).map(anchorName).join(' → ')}</small>
          <div className="chip-row">
            <button className="button" onClick={()=>addPath(route.mode,'primary',route)}>{zh?'加入为主路线':'Add as primary'}</button>
            <button className="button" onClick={()=>addPath(route.mode,'alternate',route)}>{zh?'加入为备选':'Add as alternate'}</button>
          </div>
        </li>)}</ul>
      </details>
      {notice&&<p role="status" className="muted">{notice}</p>}
      {confirmRemove?<div className="lane-delete"><p>{zh?'要从草稿删除此 OD 的全部路径吗？':'Delete this OD and all its paths from the draft?'}</p>
        <div className="chip-row">
          <button className="button" onClick={()=>setConfirmRemove(false)}>{zh?'取消':'Cancel'}</button>
          <button className="button" onClick={remove}>{zh?'确认删除 OD':'Confirm OD deletion'}</button>
        </div>
      </div>:<button className="button" onClick={()=>setConfirmRemove(true)}>{zh?'删除 OD':'Delete OD'}</button>}
    </fieldset>
  </aside>
}
