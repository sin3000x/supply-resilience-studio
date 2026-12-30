import type { MatchReason } from '../../services/keywordFilter'

export function MatchReasons({
  reasons,
  showRuleName = false,
}: {
  reasons?: MatchReason[]
  showRuleName?: boolean
}) {
  if (!reasons?.length) return null
  if (!showRuleName) {
    const words = [...new Set(reasons.flatMap(({ words }) => words))]
    return (
      <div className="match-reasons">
        {words.map((word) => (
          <span key={word} className="match-reason-tag">
            {word}
          </span>
        ))}
      </div>
    )
  }
  return (
    <div className="match-reasons">
      {reasons.map(({ name, words }) => (
        <span key={name} className="match-reason-group">
          <span className="match-reason-rule">{name}</span>
          {words.map((word) => (
            <span key={word} className="match-reason-tag">
              {word}
            </span>
          ))}
        </span>
      ))}
    </div>
  )
}
