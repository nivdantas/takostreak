import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  deleteHabit,
  getHabit,
  leaveShare,
  listFriends,
  shareHabit,
  updateHabit,
} from '../../../api/api'
import type { CSSProperties } from 'react'
import type { HabitDetail as Detail, Friend } from '../../../api/api'
import TakoPet from '@/components/ui/TakoPet'
import { play } from '@/lib/sound'
import { habitsStore, toast, useHabits } from '@/lib/store'
import {
  ACCESSORIES,
  PATTERNS,
  STAGES,
  describeSchedule,
  lineFor,
  moodFor,
  skinOf,
  unitLabel,
} from '@/lib/tako'

const fail = (reason: unknown) => {
  play('error', { throttleMs: 0 })
  toast(
    reason instanceof Error ? reason.message : 'Something went wrong.',
    'error',
  )
}

export default function HabitDetail({ id }: { id: number }) {
  const navigate = useNavigate()
  const [habit, setHabit] = useState<Detail | null>(null)
  const [error, setError] = useState('')
  const [friends, setFriends] = useState<Array<Friend>>([])
  const [friend, setFriend] = useState('')
  const [poke, setPoke] = useState(0)
  // Check-ins made on the Today screen arrive through the shared store.
  const live = useHabits().habits?.find((item) => item.id === id)

  useEffect(() => {
    getHabit(id)
      .then(setHabit)
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : 'Habit not found.'),
      )
    listFriends()
      .then((data) => setFriends(data.friends))
      .catch(() => {})
  }, [id, live?.today.count, live?.today.done])

  if (error)
    return (
      <main className="app-page container">
        <Link to="/app" className="back-link">
          ← Today
        </Link>
        <p className="form-message" role="alert">
          <span aria-hidden="true">!</span> {error}
        </p>
      </main>
    )
  if (!habit)
    return (
      <main className="app-page container">
        <p className="empty">Waking {live?.pet.name ?? 'Tako'} up…</p>
      </main>
    )

  const { pet } = habit
  const mood = moodFor(habit)
  const progress = pet.next
    ? (pet.total - pet.current) / (pet.next - pet.current)
    : 1
  const rate = habit.stats.completion30

  const archive = async () => {
    try {
      const next = await updateHabit(habit.id, { archived: !habit.archived })
      habitsStore.put(next)
      toast(
        next.archived
          ? `${habit.name} is archived. Restore it from Settings.`
          : 'Restored.',
      )
      await navigate({ to: '/app' })
    } catch (reason) {
      fail(reason)
    }
  }
  const remove = async () => {
    if (
      !window.confirm(
        `Delete "${habit.name}", ${pet.name}, and every check-in? This can't be undone.`,
      )
    )
      return
    try {
      await deleteHabit(habit.id)
      habitsStore.remove(habit.id)
      toast(`${habit.name} was deleted.`)
      await navigate({ to: '/app' })
    } catch (reason) {
      fail(reason)
    }
  }
  const share = async () => {
    if (!friend) return
    try {
      await shareHabit(habit.id, Number(friend))
      play('hello', { throttleMs: 0 })
      toast('Invitation sent. The streak starts once they accept.')
      setFriend('')
    } catch (reason) {
      fail(reason)
    }
  }
  const unshare = async () => {
    if (!window.confirm('Stop sharing this streak? Your own streak stays.'))
      return
    try {
      const next = await leaveShare(habit.id)
      habitsStore.put(next)
      setHabit({ ...habit, share: null })
    } catch (reason) {
      fail(reason)
    }
  }

  return (
    <main className="app-page container detail">
      <Link to="/app" className="back-link">
        ← Today
      </Link>

      <section className="detail-hero">
        <div
          className="detail-pet"
          style={{ '--pet': skinOf(pet.color) } as CSSProperties}
        >
          <span className="pet-halo" aria-hidden="true" />
          <TakoPet
            look={pet}
            stage={pet.stage}
            mood={mood}
            label={`Poke ${pet.name}`}
            onPoke={() => setPoke((value) => value + 1)}
          />
          <p className="speech" aria-live="polite">
            {lineFor(pet.personality, mood, poke + habit.id)}
          </p>
        </div>
        <div className="detail-copy">
          <p className="eyebrow">
            {describeSchedule(habit)}
            {habit.goal > 1 &&
              ` · ${habit.goal} ${habit.unit || 'times'} a day`}
            {habit.reminderTime && ` · reminder ${habit.reminderTime}`}
          </p>
          <h1>
            <span aria-hidden="true">{habit.emoji}</span> {habit.name}
          </h1>
          <p className="lead">
            {pet.name}, a {pet.personality}{' '}
            {STAGES[pet.stage].label.toLowerCase()}.
          </p>
          <div className="level">
            <div className="level-head">
              <strong>Level {pet.level}</strong>
              <span>
                {pet.next
                  ? `${pet.next - pet.total} more day${pet.next - pet.total === 1 ? '' : 's'} to level ${pet.level + 1}`
                  : 'Max level'}
              </span>
            </div>
            <div
              className="level-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <i style={{ transform: `scaleX(${progress})` }} />
            </div>
          </div>
          <div className="actions">
            <Link
              to="/app/edit/$id"
              params={{ id: String(habit.id) }}
              className="button"
            >
              Edit habit & Tako
            </Link>
          </div>
        </div>
      </section>

      <section className="stat-grid" aria-label="Numbers">
        <Stat
          label="Current streak"
          value={unitLabel(habit.streakUnit, habit.streak)}
        />
        <Stat
          label="Best streak"
          value={unitLabel(habit.streakUnit, habit.best)}
        />
        <Stat label="Days done" value={String(habit.total)} />
        <Stat
          label="Last 30 days"
          value={rate === null ? '—' : `${Math.round(rate * 100)}%`}
        />
        <Stat
          label="Streak freezes"
          value={`❄ ${habit.freezes}`}
          hint={`Earned every ${habit.streakUnit === 'week' ? '4 weeks' : '7 days'} in a row, up to 2.`}
        />
      </section>

      <section className="detail-section">
        <div className="section-label">
          <span>Badges</span>
        </div>
        <ul className="badges">
          {habit.milestones.map((milestone) => (
            <li
              key={milestone.threshold}
              data-reached={milestone.reached || undefined}
            >
              <strong>{milestone.threshold}</strong>
              <span>{habit.streakUnit === 'week' ? 'weeks' : 'days'}</span>
              {!milestone.reached && <small>🔒</small>}
            </li>
          ))}
        </ul>
      </section>

      <section className="detail-section">
        <div className="section-label">
          <span>The last year</span>
          <span>{habit.total} days done</span>
        </div>
        <Heatmap days={habit.days} />
        <ul className="legend" aria-label="Legend">
          {[
            ['done', 'Done'],
            ['partial', 'Partly'],
            ['frozen', 'Freeze'],
            ['missed', 'Missed'],
          ].map(([status, label]) => (
            <li key={status} data-status={status}>
              <i /> {label}
            </li>
          ))}
        </ul>
      </section>

      <section className="detail-section">
        <div className="section-label">
          <span>Days done per week</span>
          <span>Last 12 weeks</span>
        </div>
        <ol className="week-chart">
          {habit.stats.weeks.map((week) => (
            <li
              key={week.start}
              title={`Week of ${week.start}: ${week.done} days`}
            >
              <i style={{ transform: `scaleY(${week.done / 7})` }} />
              <span>{week.done}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="detail-section">
        <div className="section-label">
          <span>Together</span>
        </div>
        {habit.share ? (
          <div className="shared">
            <div className="shared-pets">
              <TakoPet
                still
                look={pet}
                stage={pet.stage}
                mood={habit.today.done ? 'happy' : 'idle'}
                label={pet.name}
              />
              {habit.share.members.map((member) => (
                <figure key={member.userId}>
                  <TakoPet
                    still
                    look={member.pet}
                    stage={member.pet.stage}
                    mood={member.doneToday ? 'happy' : 'idle'}
                    label={`${member.username}'s ${member.pet.name}`}
                  />
                  <figcaption>
                    {member.username} {member.doneToday ? '✓' : '· not yet'}
                  </figcaption>
                </figure>
              ))}
            </div>
            <p className="lead">
              Shared streak:{' '}
              <strong>{unitLabel(habit.share.unit, habit.share.streak)}</strong>{' '}
              (best {habit.share.best}). It only grows on days you both check
              in.
            </p>
            <button type="button" className="text-link" onClick={unshare}>
              Stop sharing
            </button>
          </div>
        ) : friends.length ? (
          <div className="share-form">
            <label>
              <span>Keep this streak with a friend</span>
              <select
                value={friend}
                onChange={(event) => setFriend(event.target.value)}
              >
                <option value="">Choose a friend</option>
                {friends.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.username}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button button-small"
              disabled={!friend}
              onClick={share}
            >
              Invite
            </button>
          </div>
        ) : (
          <p className="hint">
            Streaks are easier together.{' '}
            <Link to="/app/friends" className="text-link">
              Add a friend
            </Link>{' '}
            to share this one.
          </p>
        )}
      </section>

      {habit.notes.length > 0 && (
        <section className="detail-section">
          <div className="section-label">
            <span>Notes</span>
          </div>
          <ul className="notes">
            {habit.notes.map((note) => (
              <li key={note.day}>
                <time dateTime={note.day}>
                  {new Date(`${note.day}T12:00:00`).toLocaleDateString('en', {
                    month: 'short',
                    day: 'numeric',
                  })}
                </time>
                <p>{note.note}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="detail-section">
        <div className="section-label">
          <span>{pet.name}’s wardrobe</span>
        </div>
        <ul className="wardrobe">
          {[
            ...PATTERNS.filter((item) => item.level > 1),
            ...ACCESSORIES.filter((item) => item.level > 1),
          ]
            .sort((a, b) => a.level - b.level)
            .map((item) => (
              <li
                key={item.id}
                data-locked={item.level > pet.level || undefined}
              >
                <strong>{item.label}</strong>
                <span>
                  {item.level > pet.level
                    ? `🔒 Level ${item.level}`
                    : 'Unlocked'}
                </span>
              </li>
            ))}
        </ul>
      </section>

      <section className="detail-section danger">
        <button
          type="button"
          className="button button-outline button-small"
          onClick={archive}
        >
          {habit.archived ? 'Restore' : 'Archive'}
        </button>
        <button type="button" className="text-link" onClick={remove}>
          Delete forever
        </button>
      </section>
    </main>
  )
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string
  value: string
  hint?: string
}) {
  return (
    <div className="stat" title={hint}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

/** A year of days, one column per week, Monday at the top. */
function Heatmap({ days }: { days: Detail['days'] }) {
  const first = new Date(`${days[0].day}T12:00:00`)
  const offset = (first.getDay() + 6) % 7
  const cells = [...Array.from({ length: offset }, () => null), ...days]
  return (
    <div className="heatmap-scroll">
      <ol className="heatmap" aria-label="Every day of the last year">
        {cells.map((cell, index) =>
          cell ? (
            <li
              key={cell.day}
              data-status={cell.status}
              title={`${cell.day}: ${cell.status}${cell.count > 1 ? ` (${cell.count})` : ''}`}
            />
          ) : (
            <li key={`pad-${index}`} aria-hidden="true" data-status="pad" />
          ),
        )}
      </ol>
    </div>
  )
}
