import { useId } from 'react'

type BrandProps = {
  className?: string
}

/** SVG ids must be unique on the page and plain enough for url(#id). */
function useSvgId(): string {
  return `jdb${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
}

/**
 * The JoinDB mark: two tables linked like chain links, one passing over the other. Same drawing as
 * public/favicon.svg. Decorative: give the surrounding link or heading the accessible name.
 */
export function BrandMark({ className }: BrandProps) {
  const id = useSvgId()
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-l`} x1="3" y1="7" x2="41" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--color-brand-violet)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-brand-indigo)' }} />
        </linearGradient>
        <linearGradient
          id={`${id}-r`}
          x1="23"
          y1="19"
          x2="61"
          y2="57"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" style={{ stopColor: 'var(--color-brand-blue)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-brand-cyan)' }} />
        </linearGradient>
        {/* Where one frame passes under the other, cut a gap so the weave reads on any background. */}
        <mask id={`${id}-ml`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <rect x="33.5" y="16.5" width="9" height="11" fill="#000" />
        </mask>
        <mask id={`${id}-mr`} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <rect x="21.5" y="36.5" width="9" height="11" fill="#000" />
        </mask>
      </defs>
      <rect
        x="6"
        y="10"
        width="32"
        height="32"
        rx="9"
        stroke={`url(#${id}-l)`}
        strokeWidth="6"
        mask={`url(#${id}-ml)`}
      />
      <rect
        x="26"
        y="22"
        width="32"
        height="32"
        rx="9"
        stroke={`url(#${id}-r)`}
        strokeWidth="6"
        mask={`url(#${id}-mr)`}
      />
      <rect x="11" y="15.5" width="10" height="4" rx="2" fill={`url(#${id}-l)`} />
      <rect x="11" y="23" width="7" height="3" rx="1.5" fill={`url(#${id}-l)`} opacity="0.6" />
      <rect x="43" y="46" width="10" height="4" rx="2" fill={`url(#${id}-r)`} />
      <rect x="46" y="38.5" width="7" height="3" rx="1.5" fill={`url(#${id}-r)`} opacity="0.6" />
    </svg>
  )
}

/** The JoinDB lettering. "Join" uses the current text colour; "DB" carries the brand gradient. */
export function BrandWordmark({ className }: BrandProps) {
  const id = useSvgId()
  return (
    <svg
      className={className}
      viewBox="78 12 158 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id={`${id}-db`}
          x1="176"
          y1="0"
          x2="236"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" style={{ stopColor: 'var(--color-brand-violet)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--color-brand-blue-light)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-brand-cyan)' }} />
        </linearGradient>
      </defs>
      <g strokeWidth="8">
        <g stroke="currentColor">
          <path d="M98 14V38a8 8 0 0 1-16 0v-2" />
          <circle cx="118" cy="37" r="9" />
          <path d="M138 25.5V50" />
          <path d="M149 50V24M149 36a9 9 0 0 1 18 0v14" />
        </g>
        <circle cx="138" cy="17.5" r="4.5" fill="currentColor" />
        <g stroke={`url(#${id}-db)`}>
          <path d="M180 18H189a14 14 0 0 1 0 28H180Z" />
          <path d="M224.5 46H214V18H223a6.75 6.75 0 0 1 0 13.5H214M223 31.5h1.5a7.25 7.25 0 0 1 0 14.5" />
        </g>
      </g>
    </svg>
  )
}
