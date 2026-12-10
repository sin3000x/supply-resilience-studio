import { useEffect, useId, useState } from 'react'
import { Search } from 'lucide-react'
import type { GraphNode } from '../../map/types'
import type { Language } from '../../types'
import { multimodalDataService, nodeName } from '../../services/multimodalDataService'

export function NodePicker({endpoint,type,language,label,value,onPick,onClear,disabled,fallbackNodes}: {
  endpoint?: boolean
  type?: string
  language: Language
  label: string
  value?: GraphNode
  onPick: (node:GraphNode)=>void
  onClear?: ()=>void
  disabled?: boolean
  fallbackNodes?: GraphNode[]
}) {
  const id=useId()
  const [input,setInput]=useState('')
  const [open,setOpen]=useState(false)
  const [active,setActive]=useState(0)
  const [composing,setComposing]=useState(false)
  const query=input.trim()
  const [result,setResult]=useState<{ query:string; endpoint?:boolean; type?:string; nodes?:GraphNode[]; local?:boolean }>()
  const current=open&&!disabled&&!composing&&result?.query===query&&result.endpoint===endpoint&&result.type===type?result:undefined
  const matches=current?.nodes??[]
  const activeOption=matches[active]?`${id}-${active}`:undefined
  useEffect(()=>{
    document.getElementById(activeOption??'')?.scrollIntoView({block:'nearest'})
  },[activeOption])
  useEffect(()=>{
    if(!open||disabled||composing)return
    const controller=new AbortController()
    const timer=window.setTimeout(()=>{
      void multimodalDataService.searchNodes(query,{endpoint,type},controller.signal).then(
        nodes=>{if(!controller.signal.aborted)setResult({query,endpoint,type,nodes})},
        ()=>{
          if(controller.signal.aborted)return
          const term=query.toLowerCase()
          const nodes=fallbackNodes?.filter(node=>{
            if(endpoint&&['country','chokepoint','airspace','sea_area'].includes(node.type))return false
            if(type&&node.type!==type)return false
            return term?[node.id,node.code,node.refId,node.name_en,node.name_zh,...node.aliases??[]]
              .some(value=>value?.toLowerCase().includes(term)):node.featured
          }).slice(0,8)
          setResult({query,endpoint,type,nodes,local:Boolean(fallbackNodes)})
        },
      )
    },160)
    return ()=>{window.clearTimeout(timer);controller.abort()}
  },[open,disabled,composing,query,endpoint,type,fallbackNodes])
  const pick=(node:GraphNode)=>{
    if(disabled)return
    onPick(node)
    setInput('')
    setOpen(false)
    setActive(0)
  }
  return <div className="network-picker" onBlur={event=>{
    if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)
  }}>
    <div className="network-picker-field"><Search size={14}/><input role="combobox" aria-label={label} aria-expanded={open&&!disabled}
      aria-controls={open&&!disabled?id:undefined} aria-autocomplete="list" aria-activedescendant={activeOption}
      value={open?input:value?`${nodeName(value,language)} · ${value.code??value.id}`:input} placeholder={label} disabled={disabled}
      onFocus={()=>{setOpen(true);setInput('');setActive(0)}} onClick={()=>setOpen(true)}
      onChange={event=>{setOpen(true);setInput(event.target.value);setActive(0)}}
      onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)}
      onKeyDown={event=>{
        if(composing||event.nativeEvent.isComposing||event.keyCode===229)return
        if(event.key==='Escape'){event.preventDefault();setOpen(false)}
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault()
          setOpen(true)
          if(matches.length)setActive((active+(event.key==='ArrowDown'?1:matches.length-1))%matches.length)
        }
        if(event.key==='Enter'&&open){
          event.preventDefault()
          if(matches[active])pick(matches[active])
        }
      }}/>
    {onClear&&value&&<button type="button" className="icon-button mini" disabled={disabled} aria-label={language==='zh'?`清除${label}`:`Clear selection · ${label}`} onClick={()=>{onClear();setInput('');setOpen(false)}}>×</button>}</div>
    {open&&!disabled&&<ul className="network-picker-results" id={id} role="listbox" aria-label={label}>
      {current?.local&&<li className="muted" role="presentation">{language==='zh'?'正在使用本地节点目录':'Using the local node catalog'}</li>}
      {matches.map((node,index)=><li key={node.id} id={`${id}-${index}`} role="option" aria-selected={index===active} onPointerDown={event=>event.preventDefault()} onClick={()=>pick(node)}><strong>{nodeName(node,language)}</strong><span>{node.code??node.id}{node.country?` · ${node.country}`:''}</span></li>)}
      {!matches.length&&<li className="muted" role="presentation">{composing?null:
        !current?(language==='zh'?'正在搜索节点…':'Searching for nodes…'):
        !current.nodes?(language==='zh'?'节点搜索失败，请重新输入重试。':'Search failed. Edit the query to retry.'):
        (language==='zh'?'无匹配节点':'No matching nodes')}</li>}
    </ul>}
  </div>
}
