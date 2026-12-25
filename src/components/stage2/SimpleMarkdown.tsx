import { Fragment, type ReactNode } from 'react'

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let idx = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const key = `${keyPrefix}-${idx++}`
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(<code key={key} className="code">{token.slice(1, -1)}</code>)
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
      if (linkMatch) {
        tokens.push(
          <a key={key} href={linkMatch[2]} target="_blank" rel="noreferrer noopener">
            {linkMatch[1]}
          </a>,
        )
      } else {
        tokens.push(token)
      }
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex))
  }
  return tokens
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map(cell => cell.trim())
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line)
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell))
}

export function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let blockKey = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push(
        <pre key={`b-${blockKey++}`} className="md-code-block">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      )
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`b-${blockKey++}`} />)
      i++
      continue
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const contentNodes = renderInline(headingMatch[2], `h-${blockKey}`)
      if (level === 1) blocks.push(<h3 key={`b-${blockKey++}`}>{contentNodes}</h3>)
      else if (level === 2) blocks.push(<h4 key={`b-${blockKey++}`}>{contentNodes}</h4>)
      else if (level === 3) blocks.push(<h5 key={`b-${blockKey++}`}>{contentNodes}</h5>)
      else blocks.push(<h6 key={`b-${blockKey++}`}>{contentNodes}</h6>)
      i++
      continue
    }

    // Pipe table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim()) {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      const key = blockKey++
      blocks.push(
        <div key={`b-${key}`} className="md-table-wrap">
          <table>
            <thead>
              <tr>
                {headers.map((cell, cIdx) => (
                  <th key={`th-${key}-${cIdx}`}>{renderInline(cell, `th-${key}-${cIdx}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={`tr-${key}-${rIdx}`}>
                  {headers.map((_, cIdx) => (
                    <td key={`td-${key}-${rIdx}-${cIdx}`}>
                      {renderInline(row[cIdx] ?? '', `td-${key}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      const key = blockKey++
      blocks.push(
        <blockquote key={`b-${key}`}>
          {quoteLines.map((qLine, qIdx) => (
            <Fragment key={`q-${key}-${qIdx}`}>
              {qIdx > 0 && <br />}
              {renderInline(qLine, `q-${key}-${qIdx}`)}
            </Fragment>
          ))}
        </blockquote>,
      )
      continue
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''))
        i++
      }
      const key = blockKey++
      blocks.push(
        <ul key={`b-${key}`}>
          {items.map((item, idx) => (
            <li key={`ul-${key}-${idx}`}>{renderInline(item, `ul-${key}-${idx}`)}</li>
          ))}
        </ul>,
      )
      continue
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''))
        i++
      }
      const key = blockKey++
      blocks.push(
        <ol key={`b-${key}`}>
          {items.map((item, idx) => (
            <li key={`ol-${key}-${idx}`}>{renderInline(item, `ol-${key}-${idx}`)}</li>
          ))}
        </ol>,
      )
      continue
    }

    // Paragraph
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    const key = blockKey++
    blocks.push(
      <p key={`b-${key}`}>
        {paraLines.map((pLine, pIdx) => (
          <Fragment key={`p-${key}-${pIdx}`}>
            {pIdx > 0 && <br />}
            {renderInline(pLine, `p-${key}-${pIdx}`)}
          </Fragment>
        ))}
      </p>,
    )
  }

  return <div className="markdown-body">{blocks}</div>
}
