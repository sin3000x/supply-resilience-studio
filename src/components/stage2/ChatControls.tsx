import { useEffect, useRef, type ReactNode } from 'react'
import { AlertTriangle, Loader2, RotateCcw, Send } from 'lucide-react'
import { pair as p } from '../../i18n'
import type { Language, Localized } from '../../types'

export function ChatError({
  error,
  lang,
  busy,
  retry,
}: {
  error: string
  lang: Language
  busy: boolean
  retry?: () => void
}) {
  return (
    <div className="oasis-live-error" role="alert">
      <AlertTriangle size={14} />
      <span>{error}</span>
      {retry && (
        <button type="button" className="text-button" disabled={busy} onClick={retry}>
          <RotateCcw size={13} />
          {p('重试', 'Retry')[lang]}
        </button>
      )}
    </div>
  )
}

export function ChatControls({
  lang,
  presets,
  messages,
  busy,
  loading,
  value,
  onChange,
  onSend,
  placeholder,
  busyLabel,
  children,
}: {
  lang: Language
  presets: Localized[]
  messages: readonly unknown[]
  busy: boolean
  loading: string
  value: string
  onChange: (input: string) => void
  onSend: (input: string) => void
  placeholder: string
  busyLabel: string
  children: ReactNode
}) {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, busy])

  return (
    <>
      <div className="chip-row">
        {presets.map((preset) => (
          <button
            key={preset.en}
            type="button"
            className="chip"
            disabled={busy}
            onClick={() => onSend(preset[lang])}
          >
            {preset[lang]}
          </button>
        ))}
      </div>
      <div className="report-chat-messages" ref={listRef}>
        {children}
        {busy && (
          <div className="report-chat-loading" role="status">
            <Loader2 size={14} className="spin" />
            <span>{loading}</span>
          </div>
        )}
      </div>
      <form
        className="oasis-interview-form"
        onSubmit={(e) => {
          e.preventDefault()
          onSend(value)
        }}
      >
        <input
          type="text"
          value={value}
          disabled={busy}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        <button className="button primary" type="submit" disabled={busy || !value.trim()}>
          {busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
          {busy ? busyLabel : p('发送', 'Send')[lang]}
        </button>
      </form>
    </>
  )
}
