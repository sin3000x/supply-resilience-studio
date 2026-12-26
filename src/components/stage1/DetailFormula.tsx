import { useMemo } from 'react'
import katex from 'katex'

export default function DetailFormula({
  tex,
  display = false,
  className = '',
}: {
  tex: string
  display?: boolean
  className?: string
}) {
  const html = useMemo(
    () => katex.renderToString(tex, { throwOnError: false, displayMode: display }),
    [tex, display],
  )
  return (
    <span
      className={`math-formula ${display ? 'is-display' : 'is-inline'} ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
