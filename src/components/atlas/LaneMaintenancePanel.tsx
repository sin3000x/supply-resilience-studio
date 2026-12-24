import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { anchors, countryDestinationName, endpointAnchor } from '../../services/scenarioCatalog'
import { modeTitle } from '../../map/mode-labels'
import { routingModes, type CompareData, type GraphNode, type Route } from '../../map/types'
import { laneModes, recomputeAnchorExposure } from '../../services/laneCatalogService'
import { candidateAnchors, extractPathResourceSlots, laneEndpoints, laneRouteNodes, routeRoleLabel, segmentTransportLabel } from '../../services/laneRoutes'
import { multimodalDataService, nodeName, useMapResource, useRouteParamOverrides } from '../../services/multimodalDataService'
import type { Language, Mode, PathResources, ReferenceLane, ReferencePath, RouteRole, SegmentTransportMode } from '../../types'
import { Badge } from '../ui'
import { NodePicker } from './NodePicker'

type LaneNodes = ReturnType<typeof laneRouteNodes>
const roles: RouteRole[] = ['primary', 'alternate', 'secondary_alternate']

export function useLaneComparison(from: string | undefined, to: string | undefined, avoid: string[]) {
  const overrides = useRouteParamOverrides()
  const [attempt, setAttempt] = useState(0)
  const load = useMemo(() => from && to && from !== to
    ? () => multimodalDataService.compare({ from, to, modes: routingModes, avoid, via: [] })
    : undefined, [from, to, avoid, attempt, overrides])
  const result = useMapResource(load)
  return {
    data: result?.data, failed: Boolean(result?.error), loading: Boolean(load && !result),
    retry: () => setAttempt(value => value + 1),
  }
}

type LaneComparison = ReturnType<typeof useLaneComparison>

function anchorName(id: string, ids: LaneNodes, language: Language) {
  const countryName = countryDestinationName(id, language) ?? countryDestinationName(ids.reference(id), language)
  if (countryName) return countryName
  if (Object.hasOwn(anchors, id)) return anchors[id].name[language]
  const node = ids.point(id)
  return node ? nodeName(node, language) : id
}

function anchorKind(id: string, ids: LaneNodes): string {
  if (Object.hasOwn(anchors, id)) return anchors[id].kind
  const type = ids.point(id)?.type
  if (type) return type
  return id.includes(':') ? id.split(':')[0] : ''
}

function anchorKindLabel(kind: string, language: Language): string {
  const zh = language === 'zh'
  switch (kind) {
    case 'city': return zh ? '城市' : 'City'
    case 'port': return zh ? '港口' : 'Port'
    case 'airport': return zh ? '机场' : 'Airport'
    case 'terminal':
    case 'rail-terminal':
    case 'rail': return zh ? '场站' : 'Terminal'
    case 'chokepoint': return zh ? '咽喉' : 'Chokepoint'
    case 'sea':
    case 'sea_area': return zh ? '海域' : 'Sea'
    case 'airspace': return zh ? '空域' : 'Airspace'
    case 'country': return zh ? '国家' : 'Country'
    case 'border': return zh ? '口岸' : 'Border'
    default: return zh ? '锚点' : 'Anchor'
  }
}

function pathSummary(path: ReferencePath, lane: ReferenceLane, ids: LaneNodes, language: Language) {
  const sequence = [endpointAnchor(lane.origin), ...path.anchors, endpointAnchor(lane.destination)]
    .filter((id, index, all) => index === 0 || ids.router(id) !== ids.router(all[index - 1]))
  const stopIds: string[] = []
  const stopNames: string[] = []
  const chokepoints: string[] = []
  const seas: string[] = []
  const airspaces: string[] = []
  const seenChokepoints = new Set<string>()
  const seenSeas = new Set<string>()
  const seenAirspaces = new Set<string>()

  for (const id of sequence) {
    const kind = anchorKind(id, ids)
    const name = anchorName(id, ids, language)
    if (kind === 'chokepoint') {
      if (!seenChokepoints.has(name)) {
        seenChokepoints.add(name)
        chokepoints.push(name)
      }
    } else if (kind === 'sea' || kind === 'sea_area') {
      if (!seenSeas.has(name)) {
        seenSeas.add(name)
        seas.push(name)
      }
    } else if (kind === 'airspace') {
      if (!seenAirspaces.has(name)) {
        seenAirspaces.add(name)
        airspaces.push(name)
      }
    } else if (kind === 'country') {
      continue
    } else {
      const routerId = ids.router(id)
      if (!stopIds.length || stopIds[stopIds.length - 1] !== routerId) {
        stopIds.push(routerId)
        stopNames.push(name)
      }
    }
  }

  return {
    chain: stopNames.join(' → '),
    chokepoints,
    seas,
    airspaces,
  }
}

const anchorKey = (sequence: string[], ids: LaneNodes) => sequence.map(ids.router).join('|')

function routeCandidates(data: CompareData | undefined, ids: LaneNodes) {
  if (!data) return []
  const seen = new Set<string>()
  return [...data.baseline, ...data.alternatives, ...data.landSubstitutions].flatMap(route => {
    const stops = candidateAnchors(route, ids)
    const key = `${route.mode}|${anchorKey(stops, ids)}`
    if (!stops.length || seen.has(key)) return []
    seen.add(key)
    return [{ route, stops, key }]
  }).sort((a, b) => laneModes.indexOf(a.route.mode) - laneModes.indexOf(b.route.mode))
}

function CandidateInfo({ route, language, ids }: { route: Route; language: Language; ids: LaneNodes }) {
  const zh = language === 'zh'
  const names = new Map([...route.waypoints, ...route.chokepoints].map(node => [node.id, nodeName(node, language)]))
  return <>
    <div className="lane-card-heading">
      <strong>{modeTitle(route.mode, language)}</strong>
      <span className="muted tnum">{Math.round(route.metrics.distanceKm).toLocaleString(language)} km · {route.metrics.transitDays.toLocaleString(language, { maximumFractionDigits: 1 })} {zh ? '天' : 'days'}</span>
      {route.modeled && <Badge>{zh ? '估算' : 'Estimated'}</Badge>}
    </div>
    <p className="lane-chain">{route.nodeSequence.map(id => names.get(id) ?? anchorName(id, ids, language)).join(' → ')}</p>
    <small className="muted">{zh ? '途经咽喉' : 'Chokepoints'} · {route.chokepoints.map(node => nodeName(node, language)).join(' · ') || (zh ? '无' : 'None')}</small>
  </>
}

function ComparisonStatus({ comparison, language }: { comparison: LaneComparison; language: Language }) {
  const zh = language === 'zh'
  if (comparison.loading) return <p role="status" className="lane-message">{zh ? '正在加载路网推荐路径…' : 'Loading recommended routes…'}</p>
  if (comparison.failed) return <div className="lane-message lane-card-heading">
    <span role="status">{zh ? '暂时无法加载路网推荐路径。' : 'Recommended routes are temporarily unavailable.'}</span>
    <button type="button" className="button" onClick={comparison.retry}>{zh ? '重试' : 'Retry'}</button>
  </div>
  return <p role="status" className="lane-message">{zh ? '此 OD 暂无推荐路径。' : 'There are no recommended routes for this OD.'}</p>
}

function BackButton({ language, onClick }: { language: Language; onClick: () => void }) {
  return <button type="button" className="text-button lane-back" onClick={onClick}><ArrowLeft size={15}/>{language === 'zh' ? '返回线路列表' : 'Back to lane list'}</button>
}

function updateResourceMap(
  current: Record<string, string[]> | undefined,
  key: string,
  next: string[],
): Record<string, string[]> | undefined {
  const cleaned = [...new Set(next.map(item => item.trim()).filter(Boolean))]
  const updated = { ...current }
  if (cleaned.length) updated[key] = cleaned
  else delete updated[key]
  return Object.keys(updated).length ? updated : undefined
}

function updatePathResources(
  path: ReferencePath,
  section: keyof PathResources,
  key: string,
  next: string[],
): ReferencePath {
  const current = path.resources
  const nextSection = updateResourceMap(current?.[section], key, next)
  const customs = section === 'customs' ? nextSection : current?.customs
  const segments = section === 'segments' ? nextSection : current?.segments
  if (!customs && !segments) {
    const rest = { ...path }
    delete rest.resources
    return rest
  }
  return {
    ...path,
    resources: {
      ...(customs ? { customs } : {}),
      ...(segments ? { segments } : {}),
    },
  }
}

function segmentPlaceholder(mode: SegmentTransportMode, language: Language) {
  if (language === 'zh') {
    if (mode === 'sea') return '输入船司/海运代理，回车添加（可多家）'
    if (mode === 'air') return '输入航司/空运代理，回车添加（可多家）'
    if (mode === 'rail') return '输入班列/铁运代理，回车添加（可多家）'
    return '输入卡运车队/陆运代理，回车添加（可多家）'
  }
  if (mode === 'sea') return 'Add shipping line or forwarder'
  if (mode === 'air') return 'Add airline or air forwarder'
  if (mode === 'rail') return 'Add rail operator or forwarder'
  return 'Add trucking fleet or carrier'
}

function ResourceTagEditor({
  values,
  placeholder,
  inputLabel,
  language,
  disabled,
  onChange,
}: {
  values: string[]
  placeholder: string
  inputLabel: string
  language: Language
  disabled: boolean
  onChange: (next: string[]) => void
}) {
  const zh = language === 'zh'
  const [draft, setDraft] = useState('')
  const commit = () => {
    const additions = draft
      .split(/[,，、;；]+/)
      .map(item => item.trim())
      .filter(Boolean)
    if (!additions.length) {
      setDraft('')
      return
    }
    const merged = [...new Set([...values, ...additions])]
    onChange(merged)
    setDraft('')
  }
  return <div className="lane-resource-editor">
    {values.length > 0 && <ul className="lane-resource-tags">
      {values.map(item => <li key={item} className="lane-resource-tag">
        <span>{item}</span>
        <button
          type="button"
          className="lane-resource-remove"
          disabled={disabled}
          aria-label={zh ? `移除 ${item}` : `Remove ${item}`}
          onClick={() => onChange(values.filter(entry => entry !== item))}
        >×</button>
      </li>)}
    </ul>}
    <div className="lane-resource-input-row">
      <input
        type="text"
        value={draft}
        disabled={disabled}
        aria-label={inputLabel}
        placeholder={placeholder}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          }
        }}
      />
      <button type="button" className="button mini" disabled={disabled || !draft.trim()} onClick={commit}>
        {zh ? '添加' : 'Add'}
      </button>
    </div>
  </div>
}

export function NewLaneForm({ language, catalog, nodes, ids, avoided, disabled, onAdd, onExisting, close }: {
  language: Language; catalog: ReferenceLane[]; nodes: GraphNode[]; ids: LaneNodes; avoided: string[]; disabled: boolean
  onAdd: (lane: ReferenceLane, endpoints: [GraphNode, GraphNode]) => void
  onExisting: (id: string) => void; close: () => void
}) {
  const zh = language === 'zh'
  const [from, setFrom] = useState<GraphNode>()
  const [to, setTo] = useState<GraphNode>()
  const [mode, setMode] = useState<Mode>('sea')
  const [choices, setChoices] = useState<Partial<Record<string, RouteRole>>>({})
  const identical = Boolean(from && to && from.id === to.id)
  const duplicate = from && to && catalog.find(lane => {
    const ends = laneEndpoints(lane, ids)
    return [from.id, from.refId].includes(ends.from) && [to.id, to.refId].includes(ends.to)
  })
  const ready = Boolean(from && to && !identical && !duplicate)
  const comparison = useLaneComparison(ready ? from?.id : undefined, ready ? to?.id : undefined, avoided)
  const candidates = routeCandidates(comparison.data, ids)
  const selected = candidates.flatMap(({ route, stops, key }) => {
    const role = choices[key]
    return role ? [{ mode: route.mode, role, stops }] : []
  })
  const fallback = ready && !comparison.loading && !candidates.length
  const create = () => {
    if (disabled || !ready || !from || !to || (!fallback && !selected.length)) return
    const base = `${from.id}-${to.id}`
    let id = base
    let suffix = 2
    while (catalog.some(lane => lane.id === id)) id = `${base}.${suffix++}`
    const origin = from.refId ?? ids.reference(from.id)
    const destination = to.refId ?? ids.reference(to.id)
    const modes: ReferenceLane['modes'] = {}
    for (const option of fallback ? [{ mode, role: 'primary' as const, stops: [origin, destination] }] : selected) {
      const paths = modes[option.mode]?.paths ?? []
      paths.push({ id: `${id}.${option.mode}.${paths.length + 1}`, role: option.role, anchors: option.stops })
      modes[option.mode] = { confidence: 'low', paths, anchor_exposure: recomputeAnchorExposure(paths) }
    }
    onAdd({ id, origin, destination, basis: 'reference', modes }, [from, to])
  }
  return <>
    <header className="lane-heading">
      <BackButton language={language} onClick={close}/>
      <h2 tabIndex={-1}>{zh ? '新增 OD 线路' : 'New OD lane'}</h2>
    </header>
    <form onSubmit={event => { event.preventDefault(); create() }}>
      <fieldset disabled={disabled} className="lane-controls">
        <section className="lane-section">
          <h3>{zh ? '1. 选择起点与终点' : '1. Choose an origin and destination'}</h3>
          <div className="lane-field"><span>{zh ? '起点' : 'Origin'}</span>
            <NodePicker endpoint language={language} label={zh ? '选择起点' : 'Choose origin'} value={from} disabled={disabled}
              fallbackNodes={nodes} onPick={node => { setFrom(node); setChoices({}) }} onClear={() => { setFrom(undefined); setChoices({}) }}/>
          </div>
          <div className="lane-field"><span>{zh ? '终点' : 'Destination'}</span>
            <NodePicker endpoint language={language} label={zh ? '选择终点' : 'Choose destination'} value={to} disabled={disabled}
              fallbackNodes={nodes} onPick={node => { setTo(node); setChoices({}) }} onClear={() => { setTo(undefined); setChoices({}) }}/>
          </div>
          {identical && <p role="status" className="lane-message">{zh ? '请选择不同的起点和终点。' : 'Choose different origin and destination nodes.'}</p>}
          {duplicate && <div className="lane-message lane-card-heading">
            <span role="status">{zh ? '该起终点已有线路。' : 'This OD pair already has a lane.'}</span>
            <button type="button" className="button" onClick={() => onExisting(duplicate.id)}>{zh ? '编辑已有 OD' : 'Edit existing OD'}</button>
          </div>}
        </section>
        {ready && <section className="lane-section">
          <h3>{zh ? '2. 选择要加入的路径' : '2. Choose which paths to add'}</h3>
          {!candidates.length && <ComparisonStatus comparison={comparison} language={language}/>}
          {fallback && <>
            <p className="muted">{zh ? '可先创建基础直连路径，之后在高级设置中补充途经锚点。' : 'Create a basic direct path now and add intermediate anchors in the advanced settings later.'}</p>
            <label className="lane-field">{zh ? '运输方式' : 'Transport mode'}
              <select value={mode} onChange={event => setMode(event.target.value as Mode)}>
                {laneModes.map(id => <option value={id} key={id}>{modeTitle(id, language)}</option>)}
              </select>
            </label>
          </>}
          {!!candidates.length && <>
            <p className="muted">{zh ? '为想加入的路径选择角色，再创建草稿。' : 'Choose a role for each path you want in the draft.'}</p>
            <ul className="lane-candidates">{candidates.map(({ route, key }) => <li key={key}>
              <CandidateInfo route={route} ids={ids} language={language}/>
              <div className="chip-row">{roles.map(role => <button type="button" className="chip" key={role} aria-pressed={choices[key] === role}
                onClick={() => setChoices(current => ({ ...current, [key]: current[key] === role ? undefined : role }))}>
                {routeRoleLabel(role, language)}
              </button>)}</div>
            </li>)}</ul>
          </>}
          {(fallback || !!candidates.length) && <button type="submit" className="button primary" disabled={!fallback && !selected.length}>
            {zh ? '创建并加入草稿' : 'Create and add to draft'}{!!selected.length && ` (${selected.length})`}
          </button>}
        </section>}
      </fieldset>
    </form>
  </>
}

export function LaneMaintenancePanel({ lane, savedLane, title, language, ids, comparison, change, remove, close, openLane, highlight, rememberNode, disabled, selectedRouteId }: {
  lane: ReferenceLane; savedLane?: ReferenceLane; title: string; language: Language; ids: LaneNodes; comparison: LaneComparison
  change: (lane: ReferenceLane) => void; remove: () => void; close: () => void; openLane?: () => void
  highlight: (mode: Mode, path: ReferencePath) => void; rememberNode: (node: GraphNode) => void; disabled: boolean; selectedRouteId?: string
}) {
  const zh = language === 'zh'
  const [mode, setMode] = useState<Mode>('sea')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const { from, to } = laneEndpoints(lane, ids)
  const isEndpoint = (id: string | undefined) => id !== undefined && [from, to].includes(ids.router(id))
  const candidates = routeCandidates(comparison.data, ids)
  const setPaths = (mode: Mode, paths: ReferencePath[]) => {
    change({ ...lane, modes: { ...lane.modes, [mode]: {
      confidence: lane.modes[mode]?.confidence ?? 'low', paths, anchor_exposure: recomputeAnchorExposure(paths),
    } } })
  }
  const addPath = (mode: Mode, role: RouteRole, stops: string[]) => {
    const paths = lane.modes[mode]?.paths ?? []
    let index = 1
    while ([...paths, ...savedLane?.modes[mode]?.paths ?? []].some(path => path.id === `${lane.id}.${mode}.${index}`)) index++
    const path = { id: `${lane.id}.${mode}.${index}`, role, anchors: stops }
    setPaths(mode, [...paths, path])
    highlight(mode, path)
  }
  const addLabel = (role: RouteRole) => role === 'primary'
    ? (zh ? '+ 设为主路线' : '+ Add as primary')
    : role === 'alternate'
      ? (zh ? '+ 加为主备选' : '+ Add as primary alt')
      : (zh ? '+ 加为次备选' : '+ Add as secondary alt')
  return <>
    <header className="lane-heading">
      <BackButton language={language} onClick={close}/>
      <h2 tabIndex={-1}>{title}</h2>
      <div className="lane-card-heading">
        <label className="lane-verification">{zh ? '核验状态' : 'Verification'}
          <select value={lane.basis} disabled={disabled} onChange={event => change({ ...lane, basis: event.target.value as ReferenceLane['basis'] })}>
            <option value="verified">{zh ? '已核验' : 'Verified'}</option><option value="reference">{zh ? '参考' : 'Reference'}</option>
          </select>
        </label>
        {openLane && <button type="button" className="text-button" onClick={openLane}>{zh ? '在路径推演中查看' : 'Open in Route Lab'}<ArrowUpRight size={15}/></button>}
      </div>
    </header>
    <fieldset disabled={disabled} className="lane-controls">
      <section className="lane-section">
        <h3>{zh ? '已配置路线' : 'Configured routes'}</h3>
        {laneModes.map(mode => {
          const data = lane.modes[mode]
          if (!data) return null
          return <div key={mode} className="lane-mode">
            <h4>{modeTitle(mode, language)} <small className="muted">· {data.paths.length}</small></h4>
            {data.paths.map(path => {
              const update = (updated: ReferencePath) => setPaths(mode, data.paths.map(item => item.id === path.id ? updated : item))
              const nextRole: RouteRole = path.role === 'primary' ? 'alternate' : path.role === 'alternate' ? 'secondary_alternate' : 'primary'
              const routeId = `catalog:${lane.id}:${mode}:${path.id}`
              const isSelected = selectedRouteId === routeId
              const lastPath = data.paths.length === 1
              const summary = pathSummary(path, lane, ids, language)
              const slots = extractPathResourceSlots(path, lane, mode, ids)
              const filledCustoms = slots.gateways.filter(gw => (path.resources?.customs?.[gw.anchorId]?.length ?? 0) > 0).length
              const filledSegments = slots.segments.filter(seg => (path.resources?.segments?.[seg.key]?.length ?? 0) > 0).length
              const totalSlots = slots.gateways.length + slots.segments.length
              const filledTotal = filledCustoms + filledSegments
              return <article key={path.id} data-route-id={routeId} className={`lane-path${isSelected ? ' selected' : ''}`}>
                <button type="button" className="lane-path-focus" aria-pressed={isSelected} onClick={() => highlight(mode, path)}>
                  <span className="lane-card-heading">
                    <Badge tone={path.role === 'primary' ? 'guarded' : undefined}>{routeRoleLabel(path.role, language)}</Badge>
                    <span className="muted">{modeTitle(mode, language)}</span>
                    {isSelected && <Badge tone="good">{zh ? '当前选中' : 'Selected'}</Badge>}
                  </span>
                  <strong className="lane-chain">{summary.chain}</strong>
                  {summary.chokepoints.length > 0 && <small className="muted lane-meta">{zh ? '途经咽喉' : 'Chokepoints'} · {summary.chokepoints.join(' · ')}</small>}
                  {summary.seas.length > 0 && <small className="muted lane-meta">{zh ? '途经海域' : 'Sea areas'} · {summary.seas.join(' · ')}</small>}
                  {summary.airspaces.length > 0 && <small className="muted lane-meta">{zh ? '途经空域' : 'Airspaces'} · {summary.airspaces.join(' · ')}</small>}
                  {filledTotal > 0 && <small className="muted lane-meta">{zh
                    ? `资源配置 · 清关 ${filledCustoms}/${slots.gateways.length} · 运力 ${filledSegments}/${slots.segments.length}`
                    : `Resources · Customs ${filledCustoms}/${slots.gateways.length} · Transport ${filledSegments}/${slots.segments.length}`}</small>}
                </button>
                <div className="chip-row">
                  <button type="button" className="button" onClick={() => update({ ...path, role: nextRole })}>
                    {zh ? `设为${routeRoleLabel(nextRole, language)}` : `Set as ${routeRoleLabel(nextRole, language).toLowerCase()}`}
                  </button>
                  <button type="button" className="button" disabled={lastPath}
                    onClick={() => setPaths(mode, data.paths.filter(item => item.id !== path.id))}>{zh ? '删除路径' : 'Delete path'}</button>
                </div>
                {lastPath && <small className="muted">{zh ? '此运输方式至少保留一条路径。' : 'Keep at least one path for this mode.'}</small>}
                <details className="lane-advanced lane-resources">
                  <summary>
                    <span>{zh ? '口岸清关与分段运力资源' : 'Customs & segment transport resources'}</span>
                    <small className="muted">{filledTotal > 0
                      ? (zh ? `已填 ${filledTotal}/${totalSlots}` : `${filledTotal}/${totalSlots} filled`)
                      : (zh ? '选填' : 'Optional')}</small>
                  </summary>
                  <div className="lane-resource-group">
                    <h5>{zh ? '口岸清关资源' : 'Port / gateway customs clearance'}</h5>
                    {slots.gateways.length === 0 ? (
                      <p className="muted lane-meta">{zh ? '当前路径暂无可配置的口岸节点。' : 'No gateway stops on this path.'}</p>
                    ) : slots.gateways.map(gw => {
                      const name = anchorName(gw.anchorId, ids, language)
                      const values = path.resources?.customs?.[gw.anchorId] ?? []
                      return <div key={gw.anchorId} className="lane-resource-item">
                        <div className="lane-resource-item-head">
                          <span className="lane-resource-name" title={gw.anchorId}>{name}</span>
                          <small className="lane-anchor-kind">{anchorKindLabel(gw.kind, language)}</small>
                        </div>
                        <ResourceTagEditor
                          values={values}
                          language={language}
                          disabled={disabled}
                          inputLabel={zh ? `${name} 清关资源` : `${name} customs brokers`}
                          placeholder={zh ? '输入清关行/代理名称，回车添加（可多家）' : 'Add customs broker or agent'}
                          onChange={next => update(updatePathResources(path, 'customs', gw.anchorId, next))}
                        />
                      </div>
                    })}
                  </div>
                  <div className="lane-resource-group">
                    <h5>{zh ? '分段运力资源' : 'Segment transport capacity'}</h5>
                    {slots.segments.length === 0 ? (
                      <p className="muted lane-meta">{zh ? '当前路径暂无分段。' : 'No segments on this path.'}</p>
                    ) : slots.segments.map(seg => {
                      const fromName = anchorName(seg.fromId, ids, language)
                      const toName = anchorName(seg.toId, ids, language)
                      const modeText = segmentTransportLabel(seg.mode, language)
                      const values = path.resources?.segments?.[seg.key] ?? []
                      return <div key={seg.key} className="lane-resource-item">
                        <div className="lane-resource-item-head">
                          <span className="lane-resource-name" title={seg.key}>{fromName} → {toName}</span>
                          <small className={`lane-mode-tag mode-${seg.mode}`}>{modeText}</small>
                        </div>
                        <ResourceTagEditor
                          values={values}
                          language={language}
                          disabled={disabled}
                          inputLabel={zh ? `${fromName} 到 ${toName} ${modeText}资源` : `${fromName} to ${toName} ${modeText} providers`}
                          placeholder={segmentPlaceholder(seg.mode, language)}
                          onChange={next => update(updatePathResources(path, 'segments', seg.key, next))}
                        />
                      </div>
                    })}
                  </div>
                </details>
                <details className="lane-advanced">
                  <summary>{zh ? '自定义途经锚点（高级）' : 'Customize intermediate anchors (advanced)'}</summary>
                  <ol className="lane-anchors">{path.anchors.map((id, index) => {
                    const move = (step: number) => {
                      const updated = [...path.anchors]
                      updated[index] = path.anchors[index + step]
                      updated[index + step] = id
                      update({ ...path, anchors: updated })
                    }
                    const name = anchorName(id, ids, language)
                    return <li key={`${id}-${index}`}>
                      <span className="lane-anchor-label" title={id}>
                        <span>{name}</span>
                        <small className="lane-anchor-kind">{anchorKindLabel(anchorKind(id, ids), language)}</small>
                      </span>
                      <button type="button" className="icon-button mini" aria-label={zh ? `上移 ${name}` : `Move ${name} up`}
                        disabled={index === 0 || isEndpoint(id) || isEndpoint(path.anchors[index - 1])} onClick={() => move(-1)}>↑</button>
                      <button type="button" className="icon-button mini" aria-label={zh ? `下移 ${name}` : `Move ${name} down`}
                        disabled={index === path.anchors.length - 1 || isEndpoint(id) || isEndpoint(path.anchors[index + 1])} onClick={() => move(1)}>↓</button>
                      <button type="button" className="icon-button mini" aria-label={zh ? `移除 ${name}` : `Remove ${name}`}
                        disabled={path.anchors.length === 1 || isEndpoint(id)}
                        onClick={() => update({ ...path, anchors: path.anchors.filter((_, i) => i !== index) })}>×</button>
                    </li>
                  })}</ol>
                  <NodePicker language={language} label={zh ? '添加途经锚点' : 'Add an intermediate anchor'} disabled={disabled} onPick={node => {
                    const id = node.refId ?? ids.reference(node.id)
                    if (isEndpoint(id) || path.anchors.some(anchor => ids.router(anchor) === node.id)) return
                    const stops = [...path.anchors]
                    const destination = stops.findIndex(anchor => ids.router(anchor) === to)
                    stops.splice(destination < 0 ? stops.length : destination, 0, id)
                    rememberNode(node)
                    update({ ...path, anchors: stops })
                  }}/>
                </details>
              </article>
            })}
            {savedLane?.modes[mode]?.paths.filter(path => !data.paths.some(item => item.id === path.id)).map(path =>
              <button type="button" key={path.id} className="button lane-restore" onClick={() => setPaths(mode, [...data.paths, path])}>
                <strong>{zh ? '重新启用路径' : 'Restore path'}</strong><span className="lane-chain">{pathSummary(path, lane, ids, language).chain}</span>
              </button>)}
          </div>
        })}
      </section>
      <section className="lane-section">
        <h3>{zh ? '推荐候选路径' : 'Recommended routes'}</h3>
        {!candidates.length && <ComparisonStatus comparison={comparison} language={language}/>}
        <ul className="lane-candidates">{candidates.map(({ route, stops, key }) => {
          const added = lane.modes[route.mode]?.paths.find(path => anchorKey(path.anchors, ids) === anchorKey(stops, ids))
          return <li key={key}>
            <CandidateInfo route={route} language={language} ids={ids}/>
            <div className="chip-row">{added
              ? <Badge tone="good">{zh ? '已加入' : 'Added'} ({routeRoleLabel(added.role, language)})</Badge>
              : roles.map(role => <button type="button" className="button" key={role}
                onClick={() => addPath(route.mode, role, stops)}>{addLabel(role)}</button>)}
            </div>
          </li>
        })}</ul>
        <details className="lane-advanced">
          <summary>{zh ? '高级：手动添加空白路径' : 'Advanced · Add a blank path manually'}</summary>
          <div className="chip-row">
            <select aria-label={zh ? '新路径运输方式' : 'New path transport mode'} value={mode} onChange={event => setMode(event.target.value as Mode)}>
              {laneModes.map(id => <option key={id} value={id}>{modeTitle(id, language)}</option>)}
            </select>
            {roles.map(role => <button type="button" className="button" key={role}
              onClick={() => addPath(mode, role, [endpointAnchor(lane.origin), endpointAnchor(lane.destination)])}>{addLabel(role)}</button>)}
          </div>
        </details>
      </section>
      <div className="lane-danger">
        {confirmRemove ? <div className="lane-delete"><p>{zh ? '要从草稿删除此 OD 的全部路径吗？' : 'Delete this OD and all its paths from the draft?'}</p>
          <div className="chip-row">
            <button type="button" className="button" onClick={() => setConfirmRemove(false)}>{zh ? '取消' : 'Cancel'}</button>
            <button type="button" className="button" onClick={remove}>{zh ? '确认删除 OD' : 'Confirm OD deletion'}</button>
          </div>
        </div> : <button type="button" className="text-button" onClick={() => setConfirmRemove(true)}>{zh ? '删除 OD' : 'Delete OD'}</button>}
      </div>
    </fieldset>
  </>
}
