import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { currentUser, reorderHabits } from '../../../api/api'
import HabitCard from './HabitCard'
import type { DragEvent } from 'react'
import TakoPet from '@/components/ui/TakoPet'
import { habitsStore, toast, useHabits, useRequestCount } from '@/lib/store'

/** The signed-in home: today's habits, each with its own Tako. */
export default function Today() {
  const { habits, error } = useHabits()
  const [name, setName] = useState('')
  const requests = useRequestCount()
  const [reordering, setReordering] = useState(false)
  const [dragged, setDragged] = useState<number | null>(null)

  useEffect(() => {
    currentUser()
      .then((user) => setName(user.username))
      .catch(() => {})
  }, [])

  const due = habits?.filter((habit) => habit.today.scheduled) ?? []
  const done = due.filter((habit) => habit.today.done).length

  const commitOrder = (ids: Array<number>) => {
    habitsStore.order(ids)
    reorderHabits(ids).catch(() =>
      toast("Couldn't save the new order.", 'error'),
    )
  }
  const move = (id: number, direction: -1 | 1) => {
    const ids = (habits ?? []).map((habit) => habit.id)
    const from = ids.indexOf(id)
    const to = from + direction
    if (to < 0 || to >= ids.length) return
    ids.splice(to, 0, ...ids.splice(from, 1))
    commitOrder(ids)
  }
  const drop = (event: DragEvent, target: number) => {
    event.preventDefault()
    if (dragged === null || dragged === target) return
    const ids = (habits ?? []).map((habit) => habit.id)
    ids.splice(ids.indexOf(target), 0, ...ids.splice(ids.indexOf(dragged), 1))
    commitOrder(ids)
    setDragged(null)
  }

  return (
    <main className="app-page container">
      <div className="page-head">
        <div>
          <p className="eyebrow">
            {new Date().toLocaleDateString('en', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <h1>
            {name ? `Hello, ${name}. ` : 'Hello. '}
            <em>
              {habits && due.length
                ? done === due.length
                  ? 'All done today.'
                  : `${done} of ${due.length} done.`
                : 'One day at a time.'}
            </em>
          </h1>
        </div>
        <div className="page-actions">
          {habits && habits.length > 1 && (
            <button
              type="button"
              className="button button-outline button-small"
              aria-pressed={reordering}
              onClick={() => setReordering((value) => !value)}
            >
              {reordering ? 'Done' : 'Reorder'}
            </button>
          )}
          <Link to="/app/new" className="button button-small">
            + New habit
          </Link>
        </div>
      </div>

      {requests > 0 && (
        <Link to="/app/friends" className="banner">
          <span aria-hidden="true">👥</span>
          {requests === 1
            ? 'A friend wants to keep a streak with you.'
            : `${requests} friends want to keep streaks with you.`}
          <span aria-hidden="true">→</span>
        </Link>
      )}

      {error && !habits && (
        <p className="form-message" role="alert">
          <span aria-hidden="true">!</span> {error}
        </p>
      )}
      {!habits && !error && <p className="empty">Fetching your Takos…</p>}
      {habits?.length === 0 && (
        <div className="empty-state">
          <TakoPet label="Poke Tako" mood="idle" stage="hatchling" />
          <h2>
            Every habit gets <em>its own Tako.</em>
          </h2>
          <p className="lead">
            Pick something small you want to show up for. Its Tako grows a
            little every day you do.
          </p>
          <Link to="/app/new" className="button">
            Adopt your first Tako <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}
      {habits && habits.length > 0 && (
        <ul className="habit-list" data-reordering={reordering || undefined}>
          {habits.map((habit, index) => (
            <li
              key={habit.id}
              style={{ animationDelay: `${index * 50}ms` }}
              draggable={reordering}
              data-dragging={dragged === habit.id || undefined}
              onDragStart={() => setDragged(habit.id)}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => reordering && event.preventDefault()}
              onDrop={(event) => drop(event, habit.id)}
            >
              <HabitCard
                habit={habit}
                reordering={reordering}
                onMove={(direction) => move(habit.id, direction)}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
