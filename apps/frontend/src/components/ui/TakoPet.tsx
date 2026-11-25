import { useEffect, useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { Stage } from '../../../api/api'
import type { Mood } from '@/lib/tako'
import { STAGES, skinOf } from '@/lib/tako'
import { play } from '@/lib/sound'

export type PetMood = Mood

const BODY =
  'M22 104C22 18 178 18 178 104c0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0 0 30-26 22-26 0Z'

const MOUTHS: Record<Mood, string> = {
  idle: 'M91 94q9 8 18 0',
  happy: 'M88 92q12 16 24 0Z',
  shy: 'M93 95q7 5 14 0',
  sleepy: 'M95 96q5 3 10 0',
  sad: 'M90 100q10-9 20 0',
}

export interface TakoLook {
  color?: string
  pattern?: string
  accessory?: string
}

/**
 * A Tako: each habit has its own, in its own colour, pattern and accessory.
 * It grows with its stage, bobs, blinks, watches the pointer, and hops when
 * poked or when `cheer` changes. Its face follows `mood`.
 */
export default function TakoPet({
  look = {},
  stage = 'grand',
  mood = 'idle',
  cheer = 0,
  label,
  className = '',
  still = false,
  onPoke,
}: {
  look?: TakoLook
  stage?: Stage
  mood?: Mood
  cheer?: number
  label: string
  className?: string
  /** A picture rather than a button, for use inside links. */
  still?: boolean
  onPoke?: () => void
}) {
  const ref = useRef<HTMLElement>(null)
  const [hops, setHops] = useState(0)
  const id = useId().replace(/:/g, '')

  useEffect(() => {
    const pet = ref.current
    if (!pet || !window.matchMedia('(hover: hover)').matches) return
    let frame = 0
    let point = { x: 0, y: 0 }
    const follow = () => {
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
      if (!frame) frame = requestAnimationFrame(follow)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  const skin = skinOf(look.color)
  const scale = STAGES[stage].scale
  const pattern = look.pattern ?? 'plain'
  const accessory = look.accessory ?? 'none'
  const happy = mood === 'happy'

  const art = (
    <svg key={`${hops}-${cheer}`} viewBox="0 0 200 170" aria-hidden="true">
      <defs>
        <clipPath id={`body-${id}`}>
          <path d={BODY} />
        </clipPath>
      </defs>
      {stage === 'legend' && (
        <circle className="pet-aura" cx="100" cy="86" r="84" />
      )}
      <g
        className={hops + cheer ? 'pet-body pet-hop' : 'pet-body'}
        style={{ transform: `scale(${scale})`, transformOrigin: '100px 128px' }}
      >
        <path className="pet-skin" d={BODY} style={{ fill: skin }} />
        <g clipPath={`url(#body-${id})`} className="pet-pattern">
          {pattern === 'freckles' &&
            [52, 58, 64, 136, 142, 148].map((x, index) => (
              <circle key={x} cx={x} cy={index % 3 === 1 ? 84 : 88} r="2.2" />
            ))}
          {pattern === 'spots' && (
            <>
              <circle cx="58" cy="62" r="9" />
              <circle cx="100" cy="50" r="7" />
              <circle cx="142" cy="64" r="10" />
              <circle cx="122" cy="102" r="6" />
              <circle cx="76" cy="104" r="7" />
            </>
          )}
          {pattern === 'stripes' && (
            <>
              <path d="M10 52q90-26 180 0" className="pet-stripe" />
              <path d="M10 64q90-22 180 0" className="pet-stripe" />
              <path d="M10 110q90 12 180 0" className="pet-stripe" />
            </>
          )}
        </g>
        <path className="pet-outline" d={BODY} />
        <ellipse className="pet-cheek" cx="58" cy="94" rx="11" ry="7" />
        <ellipse className="pet-cheek" cx="142" cy="94" rx="11" ry="7" />
        <g className="pet-eyes">
          <circle cx="76" cy="78" r="7" />
          <circle cx="124" cy="78" r="7" />
        </g>
        <path className="pet-mouth" d={MOUTHS[mood]} />
        <Accessory id={accessory} />
      </g>
      {(happy || stage === 'legend') && (
        <g className="pet-sparks">
          <path d="M30 34v14M23 41h14" />
          <path d="M172 26v12M166 32h12" />
          <path d="M104 4v10M99 9h10" />
        </g>
      )}
      {mood === 'sleepy' && (
        <text className="pet-z" x="150" y="40">
          z
        </text>
      )}
    </svg>
  )

  if (still)
    return (
      <span
        ref={ref}
        role="img"
        aria-label={label}
        className={`tako-pet ${className}`}
        data-mood={mood}
      >
        {art}
      </span>
    )
  return (
    <button
      ref={ref as RefObject<HTMLButtonElement>}
      type="button"
      className={`tako-pet ${className}`}
      data-mood={mood}
      data-sound="none"
      aria-label={label}
      onClick={() => {
        setHops((value) => value + 1)
        play('turn', { throttleMs: 0 })
        onPoke?.()
      }}
    >
      {art}
    </button>
  )
}

function Accessory({ id }: { id: string }) {
  switch (id) {
    case 'bow':
      return (
        <g className="pet-acc pet-acc-pink">
          <path d="M140 46l-18-12v24Z" />
          <path d="M140 46l18-12v24Z" />
          <circle cx="140" cy="46" r="5" />
        </g>
      )
    case 'leaf':
      return (
        <g className="pet-acc pet-acc-green">
          <path d="M100 41q2-10 6-16" className="pet-stem" />
          <path d="M106 25c4-12 18-14 24-10-4 10-14 16-24 10Z" />
        </g>
      )
    case 'cap':
      return (
        <g className="pet-acc pet-acc-accent">
          <path d="M50 60C56 24 144 24 150 60Z" />
          <path d="M146 58c18 0 32 4 36 12-16 4-30 0-40-6Z" />
          <circle cx="100" cy="30" r="4" />
        </g>
      )
    case 'glasses':
      return (
        <g className="pet-acc pet-glasses">
          <circle cx="76" cy="78" r="15" />
          <circle cx="124" cy="78" r="15" />
          <path d="M91 77q9-6 18 0" />
        </g>
      )
    case 'scarf':
      return (
        <g className="pet-acc pet-acc-accent">
          <path d="M28 100q72 18 144 0v12q-72 18-144 0Z" />
          <path d="M138 110l6 26 12-2-4-26Z" />
        </g>
      )
    case 'flower':
      return (
        <g className="pet-acc pet-flower">
          {[0, 72, 144, 216, 288].map((angle) => (
            <circle
              key={angle}
              cx={64 + Math.cos((angle * Math.PI) / 180) * 8}
              cy={42 + Math.sin((angle * Math.PI) / 180) * 8}
              r="6"
            />
          ))}
          <circle cx="64" cy="42" r="5" className="pet-flower-heart" />
        </g>
      )
    case 'crown':
      return (
        <g className="pet-acc pet-crown">
          <path d="M76 44l4-26 12 14 8-18 8 18 12-14 4 26Z" />
        </g>
      )
    default:
      return null
  }
}
