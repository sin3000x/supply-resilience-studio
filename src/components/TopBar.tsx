import { useRouteParamOverrides } from '../hooks/useMapResource'
import { sameParams } from '../services/routeDecisions'
import { presets } from '../domain/meaPlanning'
import {
  Activity,
  ArrowRight,
  FlaskConical,
  GitFork,
  Moon,
  Sparkles,
  Sun,
  Monitor,
  ChevronDown,
  Globe2,
} from 'lucide-react'
import { translator } from '../i18n'
import type { AppState, Stage, Theme } from '../types'

const stages = [
  { id: 1, key: 'stage1', Icon: Activity },
  { id: 2, key: 'stage2', Icon: GitFork },
] as const
export function TopBar({
  state,
  isManualRun,
  atlasOpen,
  playgroundOpen,
  toggleAtlas,
  togglePlayground,
  go,
  setTheme,
  toggleLanguage,
  toggleCopilot,
}: {
  state: AppState
  isManualRun: boolean
  atlasOpen: boolean
  playgroundOpen: boolean
  toggleAtlas: () => void
  togglePlayground: () => void
  go: (stage: Stage) => void
  setTheme: (theme: Theme) => void
  toggleLanguage: () => void
  toggleCopilot: () => void
}) {
  const t = translator(state.language)
  const overrides = useRouteParamOverrides()
  const adoptedCount = Object.values(state.adoptedRoutes).filter(saved => sameParams(saved, overrides)).length
  const strategyCount = state.meaHubs?.length ?? (state.decisionView === 'nodes' ? presets[2].ids.length : 0)
  const playgroundCount = adoptedCount + strategyCount
  const progress = state.runProgress ?? state.simulation?.rounds.length ?? 0
  const simulationLabel = state.simulationError ? '推演失败'
    : state.simulationStatus === 'loading' ? `推演中 ${progress}/3`
    : state.personasDirty || state.scenarioBriefDirty ? '有未应用修改'
    : `${isManualRun ? '已推演' : '预置'} ${progress}/3 轮`
  const counts = [
    `${state.selectedEventIds.length} ${t('eventsSelected')}`,
    state.language === 'zh' ? simulationLabel : `${progress}/3 ${t('rounds')}`,
  ]
  const ThemeIcon = state.theme === 'dark' ? Moon : state.theme === 'light' ? Sun : Monitor
  return (
    <header className="topbar">
      <button className="brand" onClick={() => go(1)}>
        <svg viewBox="0 0 64 64" className="brand-mark" aria-hidden="true">
          <rect x="2" y="2" width="60" height="60" rx="16" className="brand-tile" />
          <path
            d="M13 32 C19 46, 26 46, 32 32 C38 18, 45 18, 51 32"
            fill="none"
            stroke="var(--primary)"
            strokeOpacity="0.32"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M13 32 C19 18, 26 18, 32 32 C38 46, 45 46, 51 32"
            fill="none"
            stroke="var(--brand)"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
          <circle cx="13" cy="32" r="3.5" fill="var(--brand)" />
          <circle cx="32" cy="32" r="4" className="brand-hub" stroke="var(--brand)" strokeWidth="2.8" />
          <circle cx="51" cy="32" r="3.5" fill="var(--primary)" />
        </svg>
        <span>
          <strong>
            ResilFlow<span className="brand-dot">.</span>
          </strong>
          <small>{t('studio')}</small>
        </span>
      </button>
      <nav className="stepper" aria-label={t('studio')}>
        {stages.map(({ id, key, Icon }, index) => (
          <div className="step-wrap" key={id}>
            <button
              className={`step ${!atlasOpen && !playgroundOpen && state.stage === id ? 'current' : ''}`}
              aria-current={!atlasOpen && !playgroundOpen && state.stage === id ? 'step' : undefined}
              onClick={() => go(id)}
            >
              <Icon size={15} />
              <span>
                <strong>{t(key)}</strong>
                <small>{counts[index]}</small>
              </span>
            </button>
            {id === 1 && <ArrowRight className="step-arrow" size={12} />}
          </div>
        ))}
        <span className="nav-divider" aria-hidden="true" />
        <button
          className={`step step-playground ${playgroundOpen ? 'current' : ''}`}
          aria-current={playgroundOpen ? 'page' : undefined}
          onClick={togglePlayground}
        >
          <FlaskConical size={15} />
          <span>
            <strong>{t('playground')}</strong>
            <small>
              {playgroundCount > 0
                ? state.language === 'zh'
                  ? `${adoptedCount} 采纳 · ${strategyCount} 仓试算`
                  : `${adoptedCount} adopted · ${strategyCount} what-if`
                : state.language === 'zh'
                  ? '路径与节点试算'
                  : 'Algorithm sandbox'}
            </small>
          </span>
        </button>
      </nav>
      <div className="top-controls">
        <button
          className="button language-button"
          title={t('language')}
          aria-label={t('language')}
          onClick={toggleLanguage}
        >
          <span className={state.language === 'zh' ? 'language-active' : ''}>中</span>
          <span className="divider-text">/</span>
          <span className={state.language === 'en' ? 'language-active' : ''}>EN</span>
        </button>
        <label className="theme-control button" title={t('theme')}>
          <ThemeIcon size={15} />
          <ChevronDown size={12} />
          <select
            aria-label={t('theme')}
            value={state.theme}
            onChange={(event) => setTheme(event.target.value as Theme)}
          >
            <option value="light">{t('light')}</option>
            <option value="dark">{t('dark')}</option>
            <option value="system">{t('system')}</option>
          </select>
        </label>
        <button
          className={`button atlas-button ${atlasOpen ? 'active' : ''}`}
          onClick={toggleAtlas}
          aria-pressed={atlasOpen}
        >
          <Globe2 size={15} />
          {state.language === 'zh' ? '全球航网' : 'Network Atlas'}
        </button>
        <button
          className={`button copilot-button ${state.copilotOpen ? 'active' : ''}`}
          onClick={toggleCopilot}
          aria-pressed={state.copilotOpen}
        >
          <Sparkles size={15} /> Copilot AI
        </button>
      </div>
    </header>
  )
}
