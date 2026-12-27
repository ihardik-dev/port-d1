import type { CSSProperties } from 'react'
import { getLineBadgeColors, getLineMeta, getLineVarName, sortLineKeys } from '../lib/lines'

type LineBadgeProps = {
  line: string
  variant?: 'plate' | 'compact' | 'dot'
}

export function LineBadge({ line, variant = 'plate' }: LineBadgeProps) {
  const meta = getLineMeta(line)
  const token = getLineVarName(line)

  if (variant === 'dot') {
    return (
      <span
        className="line-dot"
        style={{ backgroundColor: `var(--line-${token})` }}
        title={meta.label}
        aria-label={meta.label}
      />
    )
  }

  if (variant === 'compact') {
    return (
      <span
        className="line-chip-code"
        style={getLineBadgeColors(line)}
        title={meta.label}
      >
        {meta.code}
      </span>
    )
  }

  return (
    <span className="line-plate" style={{ '--badge-color': `var(--line-${token})` } as CSSProperties}>
      <span className="line-plate-code">{meta.code}</span>
      <span className="line-plate-name">{meta.shortLabel}</span>
    </span>
  )
}

type LineDotsProps = {
  lines: string[]
  mode?: 'dot' | 'code'
}

export function LineStrip({ lines, mode = 'dot' }: LineDotsProps) {
  const sorted = sortLineKeys(lines)
  if (sorted.length === 0) return null

  return (
    <span className="line-strip">
      {sorted.map((line) => (
        <LineBadge key={line} line={line} variant={mode === 'code' ? 'compact' : 'dot'} />
      ))}
    </span>
  )
}
