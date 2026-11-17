import type { ReactNode } from 'react'

const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** Weekday initials for the seven days ending today, oldest first. */
export function weekLabels(today = new Date()) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today)
    day.setDate(day.getDate() + index - 6)
    return INITIALS[day.getDay()]
  })
}

/** One habit: its week of bars, its run, and the check-in for today. */
export default function HabitRow({
  name,
  streak,
  week,
  done,
  labels,
  busy = false,
  onToggle,
  action,
}: {
  name: string
  streak: number
  week: Array<boolean>
  done: boolean
  labels: Array<string>
  busy?: boolean
  onToggle: () => void
  action?: ReactNode
}) {
  return (
    <li>
      <div className="habit-head">
        <span>{name}</span>
        <span className="habit-run">
          {streak} {streak === 1 ? 'day' : 'days'}
        </span>
      </div>
      <div className="habit-row">
        <div className="streak-bars" aria-hidden="true">
          {week.map((filled, index) => (
            <span
              key={index}
              className={filled ? 'day-done' : ''}
              data-sound-hover="tick"
            >
              <i />
              <b>{labels[index]}</b>
            </span>
          ))}
        </div>
        <div className="habit-actions">
          {action}
          <button
            type="button"
            className="check"
            data-sound="none"
            aria-pressed={done}
            aria-label={`${done ? 'Undo check-in for' : 'Check in'} ${name}`}
            disabled={busy}
            onClick={onToggle}
          >
            {done ? 'Done ✓' : 'Check in'}
          </button>
        </div>
      </div>
    </li>
  )
}
