import { useId, useState } from 'react'
import { Search } from 'lucide-react'
import type { GraphNode } from '../../map/types'
import type { Language } from '../../types'
import { nodeName, searchNodes } from '../../services/multimodalDataService'

export function NodePicker({nodes,language,label,value,onPick,onClear,disabled}: {
  nodes: GraphNode[]
  language: Language
  label: string
  value?: GraphNode
  onPick: (node:GraphNode)=>void
  onClear?: ()=>void
  disabled?: boolean
}) {
  const id=useId()
  const [input,setInput]=useState('')
  const [open,setOpen]=useState(false)
  const [active,setActive]=useState(0)
  const matches=open?searchNodes(nodes,input):[]
  const pick=(node:GraphNode)=>{
    onPick(node)
    setInput('')
    setOpen(false)
    setActive(0)
  }
  return <div className="network-picker" onBlur={event=>{
    if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)
  }}>
    <div className="network-picker-field"><Search size={14}/><input role="combobox" aria-label={label} aria-expanded={open}
      aria-controls={id} aria-autocomplete="list" aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
      value={open?input:value?`${nodeName(value,language)} · ${value.code??value.id}`:input} placeholder={label} disabled={disabled}
      onFocus={()=>{setOpen(true);setInput('');setActive(0)}} onClick={()=>setOpen(true)}
      onChange={event=>{setOpen(true);setInput(event.target.value);setActive(0)}}
      onKeyDown={event=>{
        if(event.key==='Escape'){event.preventDefault();setOpen(false)}
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault()
          setOpen(true)
          if(matches.length)setActive((active+(event.key==='ArrowDown'?1:matches.length-1))%matches.length)
        }
        if(event.key==='Enter'&&matches[active]){event.preventDefault();pick(matches[active])}
      }}/>
    {onClear&&value&&<button className="icon-button mini" aria-label={language==='zh'?'清除':'Clear'} onClick={()=>{onClear();setInput('');setOpen(false)}}>×</button>}</div>
    {open&&<ul className="network-picker-results" id={id} role="listbox" aria-label={label}>
      {matches.map((node,index)=><li key={node.id} id={`${id}-${index}`} role="option" aria-selected={index===active} onPointerDown={event=>event.preventDefault()} onClick={()=>pick(node)}><strong>{nodeName(node,language)}</strong><span>{node.code??node.id}{node.country?` · ${node.country}`:''}</span></li>)}
      {!matches.length&&<li className="muted" role="presentation">{language==='zh'?'无匹配节点':'No matching nodes'}</li>}
    </ul>}
  </div>
}
