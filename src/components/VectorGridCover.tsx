import React from 'react'

interface Props {
  src?: string | null
  label?: string
  size?: number
}

// Single shared pattern ID — all instances define the same pattern so Chromium
// resolves url(#vcg-pat) from whichever <defs> is first in the document.
const PAT_ID = 'vcg-pat'

// Static once — these never change, so there's no reason to re-allocate the
// array (and its 4 objects) on every render of every row/queue item.
const CORNER_MARKERS = [
  { left: 2, top: 2 },
  { right: 2, top: 2 },
  { left: 2, bottom: 2 },
  { right: 2, bottom: 2 },
] as const

function VectorGridCover({ src, label = 'A:000', size = 68 }: Props) {
  // Track *which* src failed rather than a boolean, so a failure can't stick to
  // a reused instance — the PlayerBar cover gets a new src on every track change.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const showArt = !!src && failedSrc !== src
  const id = Number(label.split(':')[1]) || 0
  const angle = (id * 137.5) % 360

  return (
    <div
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        position: 'relative',
        background: showArt || !id ? 'var(--bg-0)' :
          `linear-gradient(${angle}deg, rgb(var(--accent-rgb) / .7), #040a10 48%, rgb(var(--accent2-rgb) / .52))`,
        border: '1px solid rgb(var(--ink-rgb) / 0.24)',
        borderRadius: 3,
        boxShadow: '0 1px 6px #0005',
        overflow: 'hidden',
      }}
    >
      {/* Real cover art is drawn clean — nothing on top of it */}
      {showArt && (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          // The overlay SVG used to be the hit target; now the <img> is, and a native image drag
          // would trip the app-wide drop overlay and hijack the queue row's drag ghost.
          draggable={false}
          onError={() => setFailedSrc(src)}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      )}

      {/* HUD placeholder for tracks without art (or whose cover file failed to load).
          Each placeholder keeps its own <defs> so url(#vcg-pat) always resolves. */}
      {!showArt && (
        <>
          <svg
            width={size}
            height={size}
            style={{ position: 'absolute', inset: 0, color: 'var(--accent)' }}
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern id={PAT_ID} width="8" height="8" patternUnits="userSpaceOnUse">
                <path d="M 8 0 L 0 0 0 8" fill="none" stroke="currentColor" strokeWidth="0.4" opacity="0.4" />
              </pattern>
            </defs>
            <rect width={size} height={size} fill={`url(#${PAT_ID})`} />
            <circle cx={size / 2} cy={size / 2} r={size * 0.29} fill="none" stroke="currentColor" strokeWidth="0.8" opacity="0.75" />
            <circle cx={size / 2} cy={size / 2} r={size * 0.18} fill="none" style={{ stroke: 'var(--accent2)' }} strokeWidth="0.6" opacity="0.6" />
            <line x1="0" y1={size / 2} x2={size} y2={size / 2} stroke="currentColor" strokeWidth="0.4" opacity="0.5" />
            <line x1={size / 2} y1="0" x2={size / 2} y2={size} stroke="currentColor" strokeWidth="0.4" opacity="0.5" />
            <text
              x={size / 2}
              y={size / 2 + 4}
              textAnchor="middle"
              fontSize={size < 32 ? 5 : 8}
              fill="currentColor"
              fontFamily='"VT323", monospace'
            >
              {label}
            </text>
          </svg>

          {/* Corner markers */}
          {size >= 40 && CORNER_MARKERS.map((pos, i) => (
            <span
              key={i}
              style={{
                position: 'absolute',
                width: 4,
                height: 4,
                border: '1px solid var(--accent)',
                ...pos,
              }}
            />
          ))}
        </>
      )}
    </div>
  )
}

// Memoized: all props are primitives (string/number), so the default shallow
// compare skips re-rendering this SVG subtree whenever a parent (TrackList on a
// playback tick, QueuePanel on a drag-over) re-renders without changing the
// cover's inputs.
export default React.memo(VectorGridCover)
