import { useEffect, useRef, useState } from 'react'
import { play } from '@/lib/sound'

export type PetMood = 'idle' | 'happy' | 'shy'

/**
 * Tako, the streak pet. It bobs, blinks, and watches the pointer; it hops
 * when poked or when `cheer` changes, and covers its eyes when `mood` is shy.
 */
export default function TakoPet({
  mood = 'idle',
  cheer = 0,
  label,
  className = '',
}: {
  mood?: PetMood
  cheer?: number
  label: string
  className?: string
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const [hops, setHops] = useState(0)

  useEffect(() => {
    const pet = ref.current
    if (!pet || !window.matchMedia('(hover: hover)').matches) return
    let frame = 0
    let point = { x: 0, y: 0 }
    const look = () => {
      frame = 0
      const box = pet.getBoundingClientRect()
      const x = point.x - (box.left + box.width / 2)
      const y = point.y - (box.top + box.height / 2)
      const reach = Math.min(1, Math.hypot(x, y) / 320)
      const angle = Math.atan2(y, x)
      pet.style.setProperty('--look-x', `${Math.cos(angle) * reach * 5}px`)
      pet.style.setProperty('--look-y', `${Math.sin(angle) * reach * 4}px`)
    }
    const onMove = (event: PointerEvent) => {
      point = { x: event.clientX, y: event.clientY }
      if (!frame) frame = requestAnimationFrame(look)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  const happy = mood === 'happy'
  return (
    <button
      ref={ref}
      type="button"
      className={`tako-pet ${className}`}
      data-mood={mood}
      data-sound="none"
      aria-label={label}
      onClick={() => {
        setHops((value) => value + 1)
        play('turn', { throttleMs: 0 })
      }}
    >
      {/* Remounting restarts the hop without tracking animation state. */}
      <svg key={`${hops}-${cheer}`} viewBox="0 0 200 170" aria-hidden="true">
        <g className={hops + cheer ? 'pet-body pet-hop' : 'pet-body'}>
          <path
            className="pet-skin"
            d="M22 104C22 18 178 18 178 104c0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0Z"
          />
          <ellipse className="pet-cheek" cx="58" cy="94" rx="11" ry="7" />
          <ellipse className="pet-cheek" cx="142" cy="94" rx="11" ry="7" />
          <g className="pet-eyes">
            <circle cx="76" cy="78" r="7" />
            <circle cx="124" cy="78" r="7" />
          </g>
          <path
            className="pet-mouth"
            d={happy ? 'M88 92q12 16 24 0Z' : 'M91 94q9 8 18 0'}
          />
        </g>
        {happy && (
          <g className="pet-sparks">
            <path d="M30 34v14M23 41h14" />
            <path d="M172 26v12M166 32h12" />
            <path d="M104 4v10M99 9h10" />
          </g>
        )}
      </svg>
    </button>
  )
}
