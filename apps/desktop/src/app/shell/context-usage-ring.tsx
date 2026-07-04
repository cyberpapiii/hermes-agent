import { memo } from 'react'

import { cn } from '@/lib/utils'

interface ContextUsageRingProps {
  className?: string
  /** Outer SVG box size in px. Statusbar icon shell uses 12 (`--statusbar-icon-size`). */
  size?: number
  percent: number
  showLabel?: boolean
  strokeWidth?: number
}

export function contextUsagePercent(percent: number | null | undefined): number {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) {
    return 0
  }

  return Math.max(0, Math.min(100, Math.round(percent)))
}

/** Compact donut + percent readout (Codex-style context meter). */
export const ContextUsageRing = memo(function ContextUsageRing({
  className,
  percent,
  showLabel = true,
  size = 12,
  strokeWidth = 1.5
}: ContextUsageRingProps) {
  const clamped = contextUsagePercent(percent)
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - clamped / 100)
  const center = size / 2

  return (
    <span
      aria-label={`${clamped}% context used`}
      className={cn(
        'inline-flex shrink-0 items-center leading-none',
        showLabel ? 'gap-1' : 'size-full justify-center',
        className
      )}
      data-slot="context-usage-ring"
    >
      <svg
        aria-hidden
        className="shrink-0 -rotate-90"
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        width={size}
      >
        <circle
          className="text-(--statusbar-detail-text) opacity-50"
          cx={center}
          cy={center}
          fill="none"
          r={radius}
          stroke="currentColor"
          strokeWidth={strokeWidth}
        />
        <circle
          className="text-(--statusbar-text) transition-[stroke-dashoffset] duration-300 ease-out"
          cx={center}
          cy={center}
          fill="none"
          r={radius}
          stroke="currentColor"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          strokeWidth={strokeWidth}
        />
      </svg>
      {showLabel ? <span className="tabular-nums">{clamped}%</span> : null}
    </span>
  )
})
