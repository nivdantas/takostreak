import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  SignedOutError,
  createHabit,
  currentUser,
  deleteHabit,
  listHabits,
  session,
  setCheckin,
} from '../../../api/api'
import type { FormEvent } from 'react'
import type { Habit } from '../../../api/api'
import Header from '@/components/home/Header'
import HabitRow, { weekLabels } from '@/components/ui/HabitRow'
import TakoPet from '@/components/ui/TakoPet'
import { play } from '@/lib/sound'

const labels = weekLabels()

/** The signed-in home: today's habits, with Tako keeping count. */
export default function Dashboard() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [habits, setHabits] = useState<Array<Habit> | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState<number | 'new' | null>(null)
  const [error, setError] = useState('')
  const [cheer, setCheer] = useState(0)

  const fail = (reason: unknown) => {
    if (reason instanceof SignedOutError) return void navigate({ to: '/login' })
    setError(reason instanceof Error ? reason.message : 'Something went wrong.')
    play('error', { throttleMs: 0 })
  }
  useEffect(() => {
    let active = true
    Promise.all([currentUser(), listHabits()])
      .then(([user, list]) => {
        if (!active) return
        setName(user.username)
        setHabits(list.habits)
      })
      .catch((reason) => active && fail(reason))
    return () => {
      active = false
    }
    // Loaded once per visit.
  }, [])

  const replace = (habit: Habit) =>
    setHabits((list) =>
      (list ?? []).map((item) => (item.id === habit.id ? habit : item)),
    )
  const toggle = async (habit: Habit) => {
    setBusy(habit.id)
    setError('')
    try {
      const next = await setCheckin(habit.id, !habit.doneToday)
      replace(next)
      if (!next.doneToday) return play('toggle', { throttleMs: 0 })
      setCheer((value) => value + 1)
      const all = (habits ?? []).every((item) =>
        item.id === next.id ? true : item.doneToday,
      )
      play(all ? 'success' : 'hello', { throttleMs: 0 })
    } catch (reason) {
      fail(reason)
    } finally {
      setBusy(null)
    }
  }
  const add = async (event: FormEvent) => {
    event.preventDefault()
    if (!draft.trim()) return
    setBusy('new')
    setError('')
    try {
      const habit = await createHabit(draft)
      setHabits((list) => [...(list ?? []), habit])
      setDraft('')
      play('hello', { throttleMs: 0 })
    } catch (reason) {
      fail(reason)
    } finally {
      setBusy(null)
    }
  }
  const remove = async (habit: Habit) => {
    if (!window.confirm(`Remove "${habit.name}" and its streak?`)) return
    setBusy(habit.id)
    try {
      await deleteHabit(habit.id)
      setHabits((list) => (list ?? []).filter((item) => item.id !== habit.id))
    } catch (reason) {
      fail(reason)
    } finally {
      setBusy(null)
    }
  }

  const done = habits?.filter((habit) => habit.doneToday).length ?? 0
  const complete = Boolean(habits?.length) && done === habits?.length
  return (
    <>
      <Header minimal>
        <button
          type="button"
          className="nav-link"
          onClick={() => {
            session.clear()
            void navigate({ to: '/' })
          }}
        >
          Sign out
        </button>
      </Header>
      <main className="dashboard container">
        <p className="eyebrow">
          {new Date().toLocaleDateString('en', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </p>
        <h1>
          {name ? `Hello, ${name}. ` : 'Hello. '}
          <em>One day at a time.</em>
        </h1>
        <div className="demo-window">
          <div className="demo-body">
            <div className="demo-pet">
              <TakoPet
                mood={complete ? 'happy' : 'idle'}
                cheer={cheer}
                label="Poke Tako"
              />
              <p className="demo-count" role="status">
                <strong>{done}</strong>
                {habits?.length
                  ? ` of ${habits.length} done today`
                  : ' done today'}
              </p>
            </div>
            <div>
              {error && (
                <p className="form-message dashboard-message" role="alert">
                  <span aria-hidden="true">!</span> {error}
                </p>
              )}
              {habits === null ? (
                !error && <p className="empty">Fetching your streaks…</p>
              ) : habits.length === 0 ? (
                <p className="empty">
                  No habits yet. Add the first thing you want to show up for.
                </p>
              ) : (
                <ul className="habits">
                  {habits.map((habit) => (
                    <HabitRow
                      key={habit.id}
                      name={habit.name}
                      streak={habit.streak}
                      week={habit.week}
                      done={habit.doneToday}
                      labels={labels}
                      busy={busy === habit.id}
                      onToggle={() => toggle(habit)}
                      action={
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Remove ${habit.name}`}
                          title="Remove"
                          disabled={busy === habit.id}
                          onClick={() => remove(habit)}
                        >
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            aria-hidden="true"
                          >
                            <path d="M5 5l14 14M19 5 5 19" />
                          </svg>
                        </button>
                      }
                    />
                  ))}
                </ul>
              )}
              <form className="add-habit" onSubmit={add}>
                <label>
                  <span>New habit</span>
                  <input
                    type="text"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Read ten pages"
                    maxLength={80}
                  />
                </label>
                <button
                  type="submit"
                  className="button button-small"
                  disabled={busy === 'new' || !draft.trim()}
                >
                  Add
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </>
  )
}
