import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { CSSProperties, FormEvent } from 'react'
import type { Habit } from '../../../api/api'
import TakoPet from '@/components/ui/TakoPet'
import { saveNote, stepCount, toggleDay } from '@/lib/actions'
import {
  describeSchedule,
  lineFor,
  moodFor,
  skinOf,
  unitLabel,
} from '@/lib/tako'

const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const initial = (day: string) => INITIALS[new Date(`${day}T12:00:00`).getDay()]
const LABELS: Record<string, string> = {
  done: 'done',
  partial: 'partly done',
  missed: 'missed',
  frozen: 'covered by a freeze',
  off: 'rest day',
  pending: 'to do',
}

/** One habit on the Today screen. */
export default function HabitCard({
  habit,
  reordering = false,
  onMove,
}: {
  habit: Habit
  reordering?: boolean
  onMove?: (direction: -1 | 1) => void
}) {
  const [busy, setBusy] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState(habit.today.note)
  const mood = moodFor(habit)
  const counted = habit.goal > 1
  const fixable = habit.days.slice(-3).map((state) => state.day)

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true)
    await work()
    setBusy(false)
  }
  const submitNote = (event: FormEvent) => {
    event.preventDefault()
    void act(async () => {
      if (await saveNote(habit, note)) setNoteOpen(false)
    })
  }

  return (
    <article
      className="habit-card"
      data-done={habit.today.done || undefined}
      data-rest={!habit.today.scheduled || undefined}
      style={
        {
          '--pet': skinOf(habit.pet.color),
        } as CSSProperties
      }
    >
      <Link
        to="/app/habits/$id"
        params={{ id: String(habit.id) }}
        className="habit-card-pet"
        aria-label={`${habit.name}: details`}
      >
        <TakoPet
          still
          look={habit.pet}
          stage={habit.pet.stage}
          mood={mood}
          cheer={habit.today.done ? 1 : 0}
          label={`${habit.pet.name}, level ${habit.pet.level}`}
        />
        <span className="pet-level">Lv {habit.pet.level}</span>
      </Link>

      <div className="habit-card-main">
        <div className="habit-card-head">
          <Link
            to="/app/habits/$id"
            params={{ id: String(habit.id) }}
            className="habit-name"
          >
            <span aria-hidden="true">{habit.emoji}</span> {habit.name}
          </Link>
          <div className="chips">
            <span className="chip chip-streak" title="Current streak">
              {unitLabel(habit.streakUnit, habit.streak)}
            </span>
            {habit.freezes > 0 && (
              <span
                className="chip chip-freeze"
                title={`${habit.freezes} streak freeze${habit.freezes > 1 ? 's' : ''}`}
              >
                ❄ {habit.freezes}
              </span>
            )}
            {habit.share && (
              <span
                className="chip"
                title={`Shared with ${habit.share.members.map((m) => m.username).join(', ')}`}
              >
                👥 {habit.share.streak}
              </span>
            )}
          </div>
        </div>
        <p className="habit-card-meta">
          {describeSchedule(habit)}
          {counted && ` · ${habit.goal} ${habit.unit || 'times'}`}
          {habit.week && ` · ${habit.week.done}/${habit.week.target} this week`}
        </p>
        <p className="habit-card-line">
          <b>{habit.pet.name}:</b>{' '}
          {lineFor(
            habit.pet.personality,
            mood,
            habit.id + Number(habit.today.day.slice(8)),
          )}
        </p>

        <div className="habit-card-row">
          <ol className="week-bars" aria-label="Last seven days">
            {habit.days.map((state) => {
              const canFix = fixable.includes(state.day) && !reordering
              const name = `${new Date(
                `${state.day}T12:00:00`,
              ).toLocaleDateString('en', {
                weekday: 'long',
              })}: ${LABELS[state.status]}`
              return (
                <li key={state.day} data-status={state.status}>
                  {canFix ? (
                    <button
                      type="button"
                      data-sound="none"
                      disabled={busy}
                      aria-label={`${name}. ${state.status === 'done' ? 'Undo' : 'Mark done'}`}
                      title={
                        state.day === habit.today.day
                          ? undefined
                          : 'Forgot to tap? Fix it here.'
                      }
                      onClick={() => act(() => toggleDay(habit, state.day))}
                    >
                      <i />
                    </button>
                  ) : (
                    <span title={name}>
                      <i />
                    </span>
                  )}
                  <b aria-hidden="true">{initial(state.day)}</b>
                </li>
              )
            })}
          </ol>

          {reordering ? (
            <div className="reorder-buttons">
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${habit.name} up`}
                onClick={() => onMove?.(-1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${habit.name} down`}
                onClick={() => onMove?.(1)}
              >
                ↓
              </button>
            </div>
          ) : (
            <div className="habit-actions">
              <button
                type="button"
                className="icon-button"
                aria-label={
                  habit.today.note
                    ? 'Edit today’s note'
                    : 'Add a note for today'
                }
                aria-expanded={noteOpen}
                data-has-note={habit.today.note ? '' : undefined}
                onClick={() => {
                  setNote(habit.today.note)
                  setNoteOpen((open) => !open)
                }}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M4 20h4L19 9l-4-4L4 16Zm9-13 4 4" />
                </svg>
              </button>
              {counted ? (
                <div
                  className="stepper"
                  role="group"
                  aria-label={`${habit.name} today`}
                >
                  <button
                    type="button"
                    data-sound="none"
                    disabled={busy || habit.today.count === 0}
                    aria-label="One less"
                    onClick={() => act(() => stepCount(habit, -1))}
                  >
                    −
                  </button>
                  <span
                    className="stepper-value"
                    data-done={habit.today.done || undefined}
                  >
                    <strong>{habit.today.count}</strong>/{habit.goal}
                    <svg viewBox="0 0 36 36" aria-hidden="true">
                      <circle cx="18" cy="18" r="16" pathLength={1} />
                      <circle
                        cx="18"
                        cy="18"
                        r="16"
                        pathLength={1}
                        className="stepper-ring"
                        style={{
                          strokeDashoffset:
                            1 - Math.min(1, habit.today.count / habit.goal),
                        }}
                      />
                    </svg>
                  </span>
                  <button
                    type="button"
                    data-sound="none"
                    disabled={busy}
                    aria-label="One more"
                    onClick={() => act(() => stepCount(habit, 1))}
                  >
                    +
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="check"
                  data-sound="none"
                  aria-pressed={habit.today.done}
                  disabled={busy}
                  onClick={() => act(() => toggleDay(habit))}
                >
                  {habit.today.done
                    ? 'Done ✓'
                    : habit.today.scheduled
                      ? 'Check in'
                      : 'Bonus day'}
                </button>
              )}
            </div>
          )}
        </div>

        {noteOpen && (
          <form className="note-form" onSubmit={submitNote}>
            <label className="sr-only" htmlFor={`note-${habit.id}`}>
              Note for today
            </label>
            <input
              id={`note-${habit.id}`}
              value={note}
              maxLength={280}
              placeholder="How did it go?"
              autoFocus
              onChange={(event) => setNote(event.target.value)}
            />
            <button
              type="submit"
              className="button button-small"
              disabled={busy}
            >
              Save
            </button>
          </form>
        )}
        {!noteOpen && habit.today.note && (
          <p className="habit-card-note">“{habit.today.note}”</p>
        )}
      </div>
    </article>
  )
}
