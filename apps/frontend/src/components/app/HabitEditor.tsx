import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { createHabit, getHabit, updateHabit } from '../../../api/api'
import type { FormEvent } from 'react'
import type {
  Habit,
  HabitInput,
  Personality,
  PetLook,
  ScheduleKind,
} from '../../../api/api'
import TakoPet from '@/components/ui/TakoPet'
import { pushStatus } from '@/lib/push'
import { play } from '@/lib/sound'
import { habitsStore, toast } from '@/lib/store'
import {
  ACCESSORIES,
  COLORS,
  EMOJIS,
  LEVELS,
  PATTERNS,
  PERSONALITIES,
  STAGES,
  lineFor,
} from '@/lib/tako'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface Form {
  name: string
  emoji: string
  kind: ScheduleKind
  days: Array<number>
  target: number
  goal: number
  unit: string
  reminder: boolean
  time: string
  petName: string
  color: string
  pattern: string
  accessory: string
  personality: Personality
}

const blank: Form = {
  name: '',
  emoji: '🐙',
  kind: 'daily',
  days: [1, 2, 3, 4, 5],
  target: 3,
  goal: 1,
  unit: '',
  reminder: false,
  time: '09:00',
  petName: 'Tako',
  color: 'peach',
  pattern: 'plain',
  accessory: 'none',
  personality: 'cheerful',
}

const fromHabit = (habit: Habit): Form => ({
  name: habit.name,
  emoji: habit.emoji,
  kind: habit.schedule.kind,
  days: habit.schedule.kind === 'weekdays' ? habit.schedule.days : blank.days,
  target: habit.schedule.target,
  goal: habit.goal,
  unit: habit.unit,
  reminder: habit.reminderTime !== null,
  time: habit.reminderTime ?? blank.time,
  petName: habit.pet.name,
  color: habit.pet.color,
  pattern: habit.pet.pattern,
  accessory: habit.pet.accessory,
  personality: habit.pet.personality,
})

/** Creates a habit, or edits one when `id` is given. */
export default function HabitEditor({ id }: { id?: number }) {
  const navigate = useNavigate()
  const [form, setForm] = useState<Form>(blank)
  const [habit, setHabit] = useState<Habit | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [pushOn, setPushOn] = useState(true)
  const level = habit?.pet.level ?? 1

  useEffect(() => {
    void pushStatus().then((status) => setPushOn(status === 'on'))
    if (id === undefined) return
    getHabit(id)
      .then((loaded) => {
        setHabit(loaded)
        setForm(fromHabit(loaded))
      })
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : 'Habit not found.'),
      )
  }, [id])

  const set = <TKey extends keyof Form>(key: TKey, value: Form[TKey]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError('')
    const input: HabitInput = {
      name: form.name,
      emoji: form.emoji,
      schedule: { kind: form.kind, days: form.days, target: form.target },
      goal: form.goal,
      unit: form.goal > 1 ? form.unit : '',
      reminderTime: form.reminder ? form.time : null,
      // Only looks that changed, so a Tako whose level dropped keeps what it wears.
      pet: Object.fromEntries(
        Object.entries({
          name: form.petName,
          color: form.color,
          pattern: form.pattern,
          accessory: form.accessory,
          personality: form.personality,
        }).filter(
          ([key, value]) => !habit || habit.pet[key as keyof PetLook] !== value,
        ),
      ),
    }
    try {
      const saved =
        id === undefined
          ? await createHabit(input)
          : await updateHabit(id, input)
      habitsStore.put(saved)
      play(id === undefined ? 'success' : 'hello', { throttleMs: 0 })
      toast(id === undefined ? `${saved.pet.name} has hatched!` : 'Saved.')
      await navigate({
        to: '/app/habits/$id',
        params: { id: String(saved.id) },
      })
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Something went wrong.',
      )
      play('error', { throttleMs: 0 })
    } finally {
      setPending(false)
    }
  }

  const look = {
    color: form.color,
    pattern: form.pattern,
    accessory: form.accessory,
  }
  const nextUnlock = LEVELS[level]
  return (
    <main className="app-page container editor">
      <Link
        to={id === undefined ? '/app' : '/app/habits/$id'}
        params={{ id: String(id) }}
        className="back-link"
      >
        ← {id === undefined ? 'Today' : 'Back to habit'}
      </Link>
      <div className="editor-grid">
        <form className="editor-form" onSubmit={submit}>
          <h1>
            {id === undefined ? 'A new habit, ' : 'Edit '}
            <em>{id === undefined ? 'a new Tako.' : form.name || 'habit'}</em>
          </h1>

          <fieldset>
            <legend>The habit</legend>
            <label>
              <span>Name</span>
              <input
                value={form.name}
                maxLength={60}
                required
                placeholder="Read ten pages"
                onChange={(event) => set('name', event.target.value)}
              />
            </label>
            <div className="field">
              <span id="emoji-label">Emoji</span>
              <div
                className="emoji-grid"
                role="radiogroup"
                aria-labelledby="emoji-label"
              >
                {EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    role="radio"
                    aria-checked={form.emoji === emoji}
                    onClick={() => set('emoji', emoji)}
                  >
                    {emoji}
                  </button>
                ))}
                <input
                  aria-label="Or type any emoji"
                  className="emoji-input"
                  value={EMOJIS.includes(form.emoji) ? '' : form.emoji}
                  maxLength={8}
                  placeholder="✦"
                  onChange={(event) =>
                    event.target.value && set('emoji', event.target.value)
                  }
                />
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>When</legend>
            <div className="segmented" role="radiogroup" aria-label="Schedule">
              {(
                [
                  ['daily', 'Every day'],
                  ['weekdays', 'Some days'],
                  ['weekly', 'Times a week'],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={form.kind === kind}
                  onClick={() => set('kind', kind)}
                >
                  {label}
                </button>
              ))}
            </div>
            {form.kind === 'weekdays' && (
              <div className="day-picker" role="group" aria-label="Days">
                {WEEKDAYS.map((label, day) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={form.days.includes(day)}
                    onClick={() =>
                      set(
                        'days',
                        form.days.includes(day)
                          ? form.days.filter((value) => value !== day)
                          : [...form.days, day].sort(),
                      )
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {form.kind === 'weekly' && (
              <Stepper
                label="Days a week"
                value={form.target}
                min={1}
                max={7}
                onChange={(value) => set('target', value)}
              />
            )}
            <p className="hint">
              {form.kind === 'weekly'
                ? 'The streak counts weeks where you reach the target.'
                : form.kind === 'weekdays'
                  ? 'Other days never break the streak, and count as a bonus when you do them.'
                  : 'Every 7 days in a row earns a streak freeze for a sick day.'}
            </p>
            {habit &&
              (habit.schedule.kind === 'weekly') !==
                (form.kind === 'weekly') && (
                <p className="hint hint-warning">
                  Switching between days and weeks starts a new streak from
                  today. Your history and best streak stay.
                </p>
              )}
            {habit && habit.goal !== form.goal && (
              <p className="hint">
                A new goal applies from today. Days you already did keep
                counting.
              </p>
            )}
          </fieldset>

          <fieldset>
            <legend>Goal</legend>
            <div className="inline-fields">
              <Stepper
                label="Each day"
                value={form.goal}
                min={1}
                max={1000}
                onChange={(value) => set('goal', value)}
              />
              {form.goal > 1 && (
                <label>
                  <span>Unit</span>
                  <input
                    value={form.unit}
                    maxLength={20}
                    placeholder="glasses"
                    onChange={(event) => set('unit', event.target.value)}
                  />
                </label>
              )}
            </div>
            <p className="hint">
              {form.goal > 1
                ? `Tap + through the day; it counts once you reach ${form.goal}.`
                : 'One tap a day. Set a number for things like glasses of water.'}
            </p>
          </fieldset>

          <fieldset>
            <legend>Reminder</legend>
            <label className="switch">
              <input
                type="checkbox"
                checked={form.reminder}
                onChange={(event) => set('reminder', event.target.checked)}
              />
              <span>Remind me</span>
            </label>
            {form.reminder && (
              <label>
                <span>At</span>
                <input
                  type="time"
                  value={form.time}
                  required
                  onChange={(event) => set('time', event.target.value)}
                />
              </label>
            )}
            {form.reminder && !pushOn && (
              <p className="hint">
                Reminders arrive on the iPhone app, and in browsers where you
                turn them on in{' '}
                <Link to="/app/settings" className="text-link">
                  Settings
                </Link>
                .
              </p>
            )}
          </fieldset>

          <fieldset>
            <legend>Its Tako</legend>
            <label>
              <span>Name</span>
              <input
                value={form.petName}
                maxLength={24}
                required
                onChange={(event) => set('petName', event.target.value)}
              />
            </label>
            <div className="field">
              <span id="color-label">Colour</span>
              <div
                className="swatches"
                role="radiogroup"
                aria-labelledby="color-label"
              >
                {Object.entries(COLORS).map(([key, color]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={form.color === key}
                    aria-label={color.label}
                    title={color.label}
                    style={{ background: color.skin }}
                    onClick={() => set('color', key)}
                  />
                ))}
              </div>
            </div>
            <div className="field">
              <span id="personality-label">Personality</span>
              <div
                className="options"
                role="radiogroup"
                aria-labelledby="personality-label"
              >
                {PERSONALITIES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={form.personality === item.id}
                    onClick={() => set('personality', item.id)}
                  >
                    <strong>{item.label}</strong>
                    <small>{item.blurb}</small>
                  </button>
                ))}
              </div>
            </div>
            <Unlockables
              label="Pattern"
              items={PATTERNS}
              value={form.pattern}
              level={level}
              onChange={(value) => set('pattern', value)}
            />
            <Unlockables
              label="Accessory"
              items={ACCESSORIES}
              value={form.accessory}
              level={level}
              onChange={(value) => set('accessory', value)}
            />
            <p className="hint">
              {nextUnlock
                ? `More looks unlock as ${form.petName || 'Tako'} grows: level ${level + 1} comes after ${nextUnlock} days done.`
                : 'Everything is unlocked. A true legend.'}
            </p>
          </fieldset>

          {error && (
            <p className="form-message" role="alert">
              <span aria-hidden="true">!</span> {error}
            </p>
          )}
          <button
            type="submit"
            className="button button-wide"
            disabled={pending}
          >
            {pending
              ? 'One moment…'
              : id === undefined
                ? `Adopt ${form.petName || 'Tako'}`
                : 'Save changes'}
          </button>
        </form>

        <aside className="editor-preview" aria-label="Preview">
          <div className="preview-card">
            <TakoPet
              look={look}
              stage={habit?.pet.stage ?? 'hatchling'}
              mood="happy"
              label={`Poke ${form.petName || 'Tako'}`}
            />
            <p className="speech">
              {lineFor(form.personality, 'idle', form.petName.length)}
            </p>
            <p className="preview-name">
              <span aria-hidden="true">{form.emoji}</span>{' '}
              {form.name || 'Your habit'}
            </p>
            <p className="eyebrow">
              {form.petName || 'Tako'} ·{' '}
              {STAGES[habit?.pet.stage ?? 'hatchling'].label} · Lv {level}
            </p>
          </div>
        </aside>
      </div>
    </main>
  )
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="stepper stepper-plain">
        <button
          type="button"
          aria-label={`Fewer: ${label}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <input
          type="number"
          aria-label={label}
          value={value}
          min={min}
          max={max}
          onChange={(event) => {
            const next = Number(event.target.value)
            if (Number.isInteger(next))
              onChange(Math.min(max, Math.max(min, next)))
          }}
        />
        <button
          type="button"
          aria-label={`More: ${label}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  )
}

function Unlockables({
  label,
  items,
  value,
  level,
  onChange,
}: {
  label: string
  items: Array<{ id: string; label: string; level: number }>
  value: string
  level: number
  onChange: (value: string) => void
}) {
  return (
    <div className="field">
      <span id={`${label}-label`}>{label}</span>
      <div
        className="options options-compact"
        role="radiogroup"
        aria-labelledby={`${label}-label`}
      >
        {items.map((item) => {
          const locked = item.level > level
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={value === item.id}
              disabled={locked}
              title={locked ? `Unlocks at level ${item.level}` : undefined}
              onClick={() => onChange(item.id)}
            >
              <strong>{item.label}</strong>
              {locked && <small>🔒 Lv {item.level}</small>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
