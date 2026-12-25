import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { Translator } from '../i18n'

export function Tabs<T extends string>({value, onChange, items, className = ''}: {
  value: T; onChange: (value: T) => void; items: {id:T; label:ReactNode}[]; className?:string
}) {
  return <div className={`tabs ${className}`}>{items.map(item => <button type="button" key={item.id} className={value===item.id?'active':''} aria-pressed={value===item.id} onClick={()=>onChange(item.id)}>{item.label}</button>)}</div>
}

export function Modal({title, children, close, t, className = ''}: {title:string; children:ReactNode; close:()=>void; t:Translator; className?:string}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(()=>{dialog.current?.showModal()},[])
  return createPortal(<dialog ref={dialog} className={`modal ${className}`.trim()} onCancel={event=>{event.preventDefault();close()}} onClick={event=>{if(event.target===event.currentTarget) close()}}>
    <div className="modal-inner"><header><h2>{title}</h2><button type="button" className="icon-button" aria-label={t('close')} onClick={close}><X size={19}/></button></header>{children}</div>
  </dialog>,document.body)
}

export function Badge({children, tone = 'plain'}: {children:ReactNode; tone?:string}) {
  return <span className={`badge tone-${tone}`}>{children}</span>
}
export function Metric({label,value,icon,tone='plain'}:{label:string;value:ReactNode;icon?:ReactNode;tone?:string}) {
  return <div className={`metric tone-${tone}`}>{icon && <span className="metric-icon">{icon}</span>}<div><span className="metric-label">{label}</span><strong className="tnum">{value}</strong></div></div>
}
export function Toggle({label, checked, onChange}: {label:string;checked:boolean;onChange:()=>void}) {
  return <button type="button" role="switch" aria-label={label} aria-checked={checked} className={`switch ${checked?'on':''}`} onClick={onChange}><span/></button>
}
