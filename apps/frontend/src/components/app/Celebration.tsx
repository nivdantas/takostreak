import { useEffect, useRef } from 'react'
import TakoPet from '@/components/ui/TakoPet'
import { celebrations, useCelebration } from '@/lib/store'
import { ACCESSORIES, PATTERNS, STAGES } from '@/lib/tako'

const PIECES = Array.from({ length: 28 }, (_, index) => index)

/** A level-up or milestone moment: confetti, a happy Tako, and what's new. */
export default function Celebration() {
  const party = useCelebration()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (party && !element.open) element.showModal()
    if (!party && element.open) element.close()
  }, [party])

  if (!party) return <dialog ref={dialog} className="celebration" />
  const { habit, kind, value } = party
  const unlocked = [
    ...ACCESSORIES.filter((item) => item.level === value),
    ...PATTERNS.filter((item) => item.level === value),
  ]
  const unit = habit.streakUnit === 'week' ? 'week' : 'day'
  return (
    <dialog
      ref={dialog}
      className="celebration"
      onClose={() => celebrations.show(null)}
      onClick={(event) => {
        if (event.target === event.currentTarget) celebrations.show(null)
      }}
    >
      <div className="confetti" aria-hidden="true">
        {PIECES.map((index) => (
          <i
            key={index}
            style={{
              left: `${(index * 37) % 100}%`,
              animationDelay: `${(index % 7) * 0.08}s`,
              animationDuration: `${1.6 + (index % 5) * 0.25}s`,
            }}
          />
        ))}
      </div>
      <TakoPet
        look={habit.pet}
        stage={habit.pet.stage}
        mood="happy"
        cheer={value}
        label={`${habit.pet.name} is celebrating`}
        className="celebration-pet"
      />
      <p className="eyebrow">
        {habit.emoji} {habit.name}
      </p>
      {kind === 'level' ? (
        <>
          <h2>
            {habit.pet.name} reached <em>level {value}.</em>
          </h2>
          <p className="lead">
            {STAGES[habit.pet.stage].label}
            {unlocked.length
              ? ` · New: ${unlocked.map((item) => item.label).join(', ')}`
              : ''}
          </p>
        </>
      ) : (
        <>
          <h2>
            {value} {unit}s <em>in a row.</em>
          </h2>
          <p className="lead">A new badge for {habit.pet.name}’s collection.</p>
        </>
      )}
      <button
        type="button"
        className="button"
        autoFocus
        onClick={() => celebrations.show(null)}
      >
        Yay!
      </button>
    </dialog>
  )
}
