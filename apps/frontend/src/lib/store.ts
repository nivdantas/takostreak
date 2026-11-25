import { useSyncExternalStore } from 'react'
import { SignedOutError, listHabits } from '../../api/api'
import type { Habit } from '../../api/api'

/**
 * The signed-in user's active habits, shared by every page so a check-in on
 * one screen shows everywhere without refetching.
 */
interface State {
  habits: Array<Habit> | null
  error: string
}
let state: State = { habits: null, error: '' }
let loading: Promise<void> | null = null
/** The device's calendar day when the list was loaded. */
let loadedOn = ''

export const deviceDay = () => {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
const listeners = new Set<() => void>()

const emit = (next: Partial<State>) => {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

export const habitsStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  get: () => state,
  /** Loads once; pass `force` to refetch. */
  load(force = false) {
    if (loading && !force) return loading
    loadedOn = deviceDay()
    const attempt = listHabits()
      .then(({ habits }) => emit({ habits, error: '' }))
      .catch((reason: unknown) => {
        // A failed load is never reused: the next call tries again.
        if (loading === attempt) loading = null
        if (reason instanceof SignedOutError) emit({ habits: null, error: '' })
        else
          emit({
            error:
              reason instanceof Error
                ? reason.message
                : 'Something went wrong.',
          })
        throw reason
      })
    loading = attempt
    return attempt
  },
  /** Reloads when the day changed since the list was loaded, e.g. a tab left open overnight. */
  async refreshIfStale() {
    if (state.habits && loadedOn && loadedOn !== deviceDay())
      await this.load(true).catch(() => {})
  },
  put(habit: Habit) {
    const list = state.habits ?? []
    const exists = list.some((item) => item.id === habit.id)
    const next = habit.archived
      ? list.filter((item) => item.id !== habit.id)
      : exists
        ? list.map((item) => (item.id === habit.id ? habit : item))
        : [...list, habit]
    emit({ habits: next })
  },
  remove(id: number) {
    emit({ habits: (state.habits ?? []).filter((item) => item.id !== id) })
  },
  order(ids: Array<number>) {
    const byId = new Map((state.habits ?? []).map((habit) => [habit.id, habit]))
    emit({
      habits: ids
        .map((id) => byId.get(id))
        .filter((habit): habit is Habit => Boolean(habit)),
    })
  },
  /** Forgets everything; call whenever the signed-in account changes. */
  reset() {
    loading = null
    loadedOn = ''
    emit({ habits: null, error: '' })
    requests.set(0)
  },
}

export function useHabits() {
  return useSyncExternalStore(habitsStore.subscribe, habitsStore.get)
}

/* ---------- Friend invitations ---------- */

let requestCount = 0
const requestListeners = new Set<() => void>()

/** How many shared-streak invitations are waiting, for the Friends tab badge. */
export const requests = {
  set(count: number) {
    if (count === requestCount) return
    requestCount = count
    requestListeners.forEach((listener) => listener())
  },
}

export function useRequestCount() {
  return useSyncExternalStore(
    (listener) => {
      requestListeners.add(listener)
      return () => requestListeners.delete(listener)
    },
    () => requestCount,
  )
}

/* ---------- Toasts ---------- */

export interface Toast {
  id: number
  text: string
  tone: 'info' | 'error'
}
let toasts: Array<Toast> = []
let nextToast = 0
const toastListeners = new Set<() => void>()

export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++nextToast
  toasts = [...toasts, { id, text, tone }]
  toastListeners.forEach((listener) => listener())
  setTimeout(() => {
    toasts = toasts.filter((item) => item.id !== id)
    toastListeners.forEach((listener) => listener())
  }, 3600)
}

export function useToasts() {
  return useSyncExternalStore(
    (listener) => {
      toastListeners.add(listener)
      return () => toastListeners.delete(listener)
    },
    () => toasts,
  )
}

/* ---------- Celebrations ---------- */

export interface Celebration {
  habit: Habit
  kind: 'level' | 'milestone' | 'complete'
  value: number
}
let celebration: Celebration | null = null
const celebrationListeners = new Set<() => void>()

export const celebrations = {
  show(next: Celebration | null) {
    celebration = next
    celebrationListeners.forEach((listener) => listener())
  },
}

export function useCelebration() {
  return useSyncExternalStore(
    (listener) => {
      celebrationListeners.add(listener)
      return () => celebrationListeners.delete(listener)
    },
    () => celebration,
  )
}

const CELEBRATED = 'tako-celebrated'

/** Each level and badge is celebrated once, even if a check-in is undone and redone. */
function firstTime(key: string) {
  try {
    const seen = new Set<string>(
      JSON.parse(localStorage.getItem(CELEBRATED) ?? '[]'),
    )
    if (seen.has(key)) return false
    seen.add(key)
    localStorage.setItem(CELEBRATED, JSON.stringify([...seen].slice(-500)))
    return true
  } catch {
    return true
  }
}

/** What changed between two versions of a habit that deserves a party. */
export function whatToCelebrate(
  before: Habit,
  after: Habit,
): Celebration | null {
  if (
    after.pet.level > before.pet.level &&
    firstTime(`${after.id}:level:${after.pet.level}`)
  )
    return { habit: after, kind: 'level', value: after.pet.level }
  const reached = (habit: Habit) =>
    habit.milestones.filter((milestone) => milestone.reached).length
  if (reached(after) > reached(before)) {
    const milestone = after.milestones.filter((item) => item.reached).at(-1)!
    if (firstTime(`${after.id}:streak:${milestone.threshold}`))
      return { habit: after, kind: 'milestone', value: milestone.threshold }
  }
  return null
}
