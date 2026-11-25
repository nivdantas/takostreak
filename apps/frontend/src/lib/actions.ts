import { checkIn } from '../../api/api'
import { celebrations, habitsStore, toast, whatToCelebrate } from './store'
import { play } from './sound'
import type { Habit } from '../../api/api'

const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : 'Something went wrong.'

/** Applies a check-in result everywhere and gives the right feedback. */
function settle(before: Habit, after: Habit) {
  habitsStore.put(after)
  const completed = after.today.done && !before.today.done
  const party = whatToCelebrate(before, after)
  if (party) {
    celebrations.show(party)
    play('success', { throttleMs: 0 })
    return
  }
  if (completed) {
    const all = (habitsStore.get().habits ?? []).every(
      (habit) => habit.today.done || !habit.today.scheduled,
    )
    play(all ? 'success' : 'hello', { throttleMs: 0 })
    if (all) toast('Everything done for today. Tako is proud of you!')
  } else
    play(after.today.count > before.today.count ? 'tick' : 'toggle', {
      throttleMs: 0,
    })
}

/**
 * Runs a check-in on the habit's current state. If the day changed since the
 * list loaded (a tab left open overnight), it reloads first, so "today" means today.
 */
async function run(habit: Habit, work: (current: Habit) => Promise<Habit>) {
  await habitsStore.refreshIfStale()
  const current =
    habitsStore.get().habits?.find((item) => item.id === habit.id) ?? habit
  try {
    const next = await work(current)
    settle(current, next)
    return next
  } catch (reason) {
    play('error', { throttleMs: 0 })
    toast(message(reason), 'error')
    return null
  }
}

const isDone = (habit: Habit, day: string) =>
  day === habit.today.day
    ? habit.today.done
    : habit.days.find((state) => state.day === day)?.status === 'done'

/** Marks a day done, or clears it (keeping any note) when it already is. Today when `day` is omitted. */
export const toggleDay = (habit: Habit, day?: string) =>
  run(habit, (current) => {
    const target = day ?? current.today.day
    return checkIn(
      current.id,
      target,
      isDone(current, target) ? { count: 0 } : {},
    )
  })

/** Changes today's count toward a numeric goal by `delta`. */
export const stepCount = (habit: Habit, delta: number) =>
  run(habit, (current) =>
    checkIn(current.id, current.today.day, {
      count: Math.max(0, Math.min(10_000, current.today.count + delta)),
    }),
  )

/** Saves today's note without changing progress. */
export const saveNote = (habit: Habit, note: string) =>
  run(habit, (current) => checkIn(current.id, current.today.day, { note }))
