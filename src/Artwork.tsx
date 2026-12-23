import { Music2, Play } from 'lucide-react'

const heights = [6, 12, 22, 10, 26, 38, 19, 30, 54, 24, 14, 34, 17, 28, 44, 22, 14, 8, 14, 6]
export function Artwork() {
  return (
    <div aria-hidden="true" className="art">
      <div className="card film">
        <Play size={29} strokeWidth={2.2} fill="currentColor" />
      </div>
      <div className="card music">
        <Music2 size={37} strokeWidth={2.4} />
      </div>
      <div className="card sound">
        {heights.map((h, i) => (
          <i key={i} style={{ height: h }} />
        ))}
      </div>
    </div>
  )
}
