import { Activity, ArrowRight, GitFork, Moon, Network, Sparkles, Sun, Monitor, ChevronDown, Globe2 } from 'lucide-react'
import { translator } from '../i18n'
import type { AppState, Stage, Theme } from '../types'

const stages = [{id:1,key:'stage1',Icon:Activity},{id:2,key:'stage2',Icon:GitFork},{id:3,key:'stage3',Icon:Network}] as const
export function TopBar({state, atlasOpen, toggleAtlas, go, setTheme, toggleLanguage, toggleCopilot}: {
  state:AppState;atlasOpen:boolean;toggleAtlas:()=>void;go:(stage:Stage)=>void;setTheme:(theme:Theme)=>void;toggleLanguage:()=>void;toggleCopilot:()=>void
}) {
  const t = translator(state.language)
  const counts = [`${state.selectedEventIds.length} ${t('eventsSelected')}`,`MiroFish · ${state.runProgress===null?state.simulation.length:state.runProgress}/3`,`${Object.keys(state.adoptedRoutes).length+state.strategies.length} ${t('adopted')}`]
  const ThemeIcon = state.theme==='dark'?Moon:state.theme==='light'?Sun:Monitor
  return <header className="topbar">
    <button className="brand" onClick={()=>go(1)}><svg viewBox="0 0 36 36" className="brand-mark" aria-hidden="true"><rect x="1" y="1" width="34" height="34" rx="9"/><path d="M7 23h5l4-11 5 13 4-8h4M8 28h20"/><circle cx="8" cy="23" r="1.4"/><circle cx="28" cy="17" r="1.4"/></svg><span><strong>ResilFlow<span className="brand-dot">.</span></strong><small>{t('studio')}</small></span></button>
    <nav className="stepper" aria-label={t('studio')}>{stages.map(({id,key,Icon},index)=><div className="step-wrap" key={id}><button className={`step ${(!atlasOpen&&state.stage===id)?'current':''}`} aria-current={(!atlasOpen&&state.stage===id)?'step':undefined} onClick={()=>go(id)}><Icon size={15}/><span><strong>{t(key)}</strong><small>{counts[index]}</small></span></button>{id!==3&&<ArrowRight className="step-arrow" size={12}/>}</div>)}</nav>
    <div className="top-controls">
      <button className="button language-button" title={t('language')} aria-label={t('language')} onClick={toggleLanguage}><span className={state.language==='zh'?'language-active':''}>中</span><span className="divider-text">/</span><span className={state.language==='en'?'language-active':''}>EN</span></button>
      <label className="theme-control button" title={t('theme')}><ThemeIcon size={15}/><ChevronDown size={12}/><select aria-label={t('theme')} value={state.theme} onChange={event=>setTheme(event.target.value as Theme)}><option value="light">{t('light')}</option><option value="dark">{t('dark')}</option><option value="system">{t('system')}</option></select></label>
      <button className={`button atlas-button ${atlasOpen?'active':''}`} onClick={toggleAtlas} aria-pressed={atlasOpen}><Globe2 size={15}/>{state.language==='zh'?'全球航网':'Network Atlas'}</button>
      <button className={`button copilot-button ${state.copilotOpen?'active':''}`} onClick={toggleCopilot} aria-pressed={state.copilotOpen}><Sparkles size={15}/> Copilot AI <i/></button>
    </div>
  </header>
}
