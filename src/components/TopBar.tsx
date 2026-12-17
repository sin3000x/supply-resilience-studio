import {
  Activity,
  ArrowRight,
  GitFork,
  Moon,
  Network,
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
  { id: 3, key: 'stage3', Icon: Network },
] as const
export function TopBar({
  state,
  atlasOpen,
  toggleAtlas,
  go,
  setTheme,
  toggleLanguage,
  toggleCopilot,
}: {
  state: AppState
  atlasOpen: boolean
  toggleAtlas: () => void
  go: (stage: Stage) => void
  setTheme: (theme: Theme) => void
  toggleLanguage: () => void
  toggleCopilot: () => void
}) {
  const t = translator(state.language)
  const adoptedCount = Object.keys(state.adoptedRoutes).length
  const strategyCount = state.strategies.length
  const stage3Summary =
    state.language === 'zh'
      ? `${adoptedCount} 采纳 · ${strategyCount} 试算`
      : `${adoptedCount} adopted · ${strategyCount} what-if`
  const counts = [
    `${state.selectedEventIds.length} ${t('eventsSelected')}`,
    `${state.runProgress ?? state.simulation?.rounds.length ?? 0}/3 ${t('rounds')}`,
    stage3Summary,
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
              className={`step ${!atlasOpen && state.stage === id ? 'current' : ''}`}
              aria-current={!atlasOpen && state.stage === id ? 'step' : undefined}
              onClick={() => go(id)}
            >
              <Icon size={15} />
              <span>
                <strong>{t(key)}</strong>
                <small>{counts[index]}</small>
              </span>
            </button>
            {id !== 3 && <ArrowRight className="step-arrow" size={12} />}
          </div>
        ))}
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
