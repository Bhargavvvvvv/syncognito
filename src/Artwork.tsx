import { useEffect, useRef } from 'react'

// A pair of mirrored waveforms flanks the headphones.
const levels = [
  2, 4, 2, 6, 11, 6, 3, 5, 3, 7, 13, 19, 9, 15, 5, 2, 4, 8, 4, 3, 6, 17, 9, 24, 34, 20, 12, 18, 8,
  3, 6, 4, 10, 14, 8, 4, 2, 4, 2,
]
const signal = levels.map((level, i) => `M${6 * i} ${-level}v${2 * level}`).join('')

// Move only the pupils. The illustration never receives file data.
export function Artwork() {
  const face = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const el = face.current!
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    function look(event: PointerEvent) {
      if (reduce.matches || event.pointerType !== 'mouse') return
      const bounds = el.getBoundingClientRect()
      const x = event.clientX - (bounds.left + bounds.width / 2)
      const y = event.clientY - (bounds.top + bounds.height * 0.65)
      const scale = Math.max(100, Math.hypot(x, y))
      el.style.setProperty('--look-x', (x / scale) * 5 + 'px')
      el.style.setProperty('--look-y', (y / scale) * 4 + 'px')
    }
    window.addEventListener('pointermove', look)
    return () => window.removeEventListener('pointermove', look)
  }, [])
  return (
    <>
      <svg
        aria-hidden="true"
        className="echo"
        viewBox="0 0 760 80"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
      >
        <path d={signal} transform="translate(0 40)" stroke="var(--track-1)" />
        <path d={signal} transform="translate(760 40) scale(-1 1)" stroke="var(--track-0)" />
      </svg>
      <svg
        ref={face}
        className="agent"
        viewBox="0 0 334 160"
        aria-hidden="true"
        fill="none"
        stroke="#111310"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <g id="ear">
            <path d="M98 68C71 63 65 82 69 102c3 15 11 19 29 15" fill="#86817e" />
            <path d="M91 77c-14-1-16 7-14 17" stroke="#ece9db" strokeWidth="3" />
            <rect
              x="83"
              y="61"
              width="24"
              height="62"
              rx="11"
              fill="#343630"
              transform="rotate(-8 95 92)"
            />
          </g>
          <path
            id="paw"
            d="M101 142q-2-20 12-20 7-7 15 0 12-2 14 13c1 16-11 18-14 13-2 9-14 8-16 0q-10 5-11-6Z"
          />
        </defs>
        <g className="accents" stroke="var(--accent)" strokeWidth="3.5">
          <path d="m52 71-19-3m24-11L42 45m26 1-7-16" />
          <path
            d="M269 30q1 14 12 16-11 2-12 15-3-13-13-15 10-2 13-16Z"
            fill="var(--accent)"
            strokeWidth="2"
          />
          <path d="M291 64v10m-5-5h10" strokeWidth="2.5" />
        </g>
        <path
          d="M257 107c45-4 35 33 16 22-12-7 4-20 26-11l16 7"
          stroke="var(--line-art)"
          strokeWidth="3"
        />
        <path
          d="m307 116 11 5-3 8-11-5Z"
          fill="var(--line-art)"
          stroke="var(--line-art)"
          strokeWidth="2"
        />
        <path d="m317 125 9 4" stroke="var(--line-art)" strokeWidth="3" />
        <g className="head">
          <path
            d="M79 88C76-19 255-19 255 88h-14C236 1 98 1 93 88Z"
            fill="#595a56"
            stroke="var(--line-art)"
            strokeWidth="2.5"
          />
          <path d="M94 61C107 7 221-2 240 61" stroke="#101210" strokeWidth="13" />
          <use href="#ear" />
          <use href="#ear" transform="translate(334 0) scale(-1 1)" />
          <path d="M91 135C87 60 112 26 167 26s80 34 76 109Z" fill="#bef768" />
          <path d="M107 74q8-30 38-35" stroke="#e6ffb5" strokeWidth="5" />
          <path
            d="M101 89c1-35 42-24 66-24s65-11 66 24c1 19-9 31-28 31-21 0-27-12-38-12s-17 12-38 12c-19 0-29-12-28-31Z"
            fill="#171915"
          />
          <g className="eyes" stroke="none">
            {[139, 195].map((x) => (
              <g key={x}>
                <ellipse cx={x} cy="91" rx="18" ry="21" fill="#fffeef" />
                <g className="pupils">
                  <ellipse cx={x + 1} cy="92" rx="9" ry="13" fill="#131512" />
                  <circle cx={x + 4} cy="87" r="2.7" fill="white" />
                </g>
              </g>
            ))}
          </g>
          <path d="M161 119q6 7 13-1" strokeWidth="3.3" />
        </g>
        <path d="M74 135h186" stroke="var(--line-art)" strokeWidth="2.5" />
        {[0, 1].map((side) => (
          <g key={side} transform={side ? 'translate(334 0) scale(-1 1)' : undefined}>
            <use href="#paw" fill="#bef768" strokeWidth="3.3" />
            <path d="m112 148-1-10m17 10-1-10" strokeWidth="2.7" />
          </g>
        ))}
      </svg>
    </>
  )
}
