/** Calls to the Tako backend (apps/backend). */
export const API_URL: string =
  import.meta.env.VITE_API_URL ??
  // Same host as the page, so a phone on the local network reaches the backend too.
  `${window.location.protocol}//${window.location.hostname}:8000`

const TOKEN_KEY = 'tako-token'

export const session = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

/** Thrown when the session is missing or no longer accepted. */
export class SignedOutError extends Error {}

export const deviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  { signedIn = true }: { signedIn?: boolean } = {},
) {
  // Signing in never sends an old session, so a wrong password reads as one.
  const token = signedIn ? session.get() : null
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error("Couldn't reach Tako. Check your connection and try again.")
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({}))
  if (response.status === 401 && token) {
    session.clear()
    throw new SignedOutError('Please sign in again.')
  }
  if (!response.ok)
    throw new Error(
      typeof data.error === 'string' ? data.error : 'Something went wrong.',
    )
  return data as T
}

/* ---------- Types shared with the backend ---------- */

export type ScheduleKind = 'daily' | 'weekdays' | 'weekly'
export type DayStatus =
  | 'done'
  | 'partial'
  | 'missed'
  | 'frozen'
  | 'off'
  | 'pending'
export type Stage = 'hatchling' | 'sprout' | 'tako' | 'grand' | 'legend'
export type Personality = 'cheerful' | 'calm' | 'cheeky' | 'sleepy'

export interface PetLook {
  name: string
  color: string
  pattern: string
  accessory: string
  personality: Personality
}

export interface Pet extends PetLook {
  level: number
  stage: Stage
  total: number
  current: number
  next: number | null
}

export interface Schedule {
  kind: ScheduleKind
  /** Weekdays for `weekdays`: 0 is Sunday. */
  days: Array<number>
  /** Days per week for `weekly`. */
  target: number
}

export interface Habit {
  id: number
  name: string
  emoji: string
  position: number
  archived: boolean
  schedule: Schedule
  goal: number
  unit: string
  reminderTime: string | null
  pet: Pet
  streak: number
  best: number
  streakUnit: 'day' | 'week'
  freezes: number
  total: number
  today: {
    day: string
    scheduled: boolean
    count: number
    done: boolean
    note: string
  }
  week: { done: number; target: number } | null
  days: Array<{ day: string; status: DayStatus; count: number }>
  milestones: Array<{ threshold: number; reached: boolean }>
  share: {
    id: number
    streak: number
    best: number
    unit: 'day' | 'week'
    doneToday: boolean
    members: Array<{
      userId: number
      username: string
      doneToday: boolean
      pet: Pet
    }>
  } | null
}

export interface HabitDetail extends Habit {
  stats: {
    completion30: number | null
    weeks: Array<{ start: string; done: number }>
  }
  notes: Array<{ day: string; note: string; count: number }>
}

export interface HabitInput {
  name?: string
  emoji?: string
  schedule?: Schedule
  goal?: number
  unit?: string
  reminderTime?: string | null
  pet?: Partial<PetLook>
  archived?: boolean
}

export interface User {
  id: number
  username: string
  email: string | null
  timezone: string
  hasPassword: boolean
  providers: { google: boolean; apple: boolean }
}

export interface Friend {
  id: number
  username: string
}

export interface ShareRequest {
  id: number
  from: Friend
  habit: { name: string; emoji: string; goal: number; unit: string }
}

/* ---------- Accounts ---------- */

export const login = (email: string, password: string) =>
  call<{ token: string }>(
    'POST',
    '/api/login',
    { email, password },
    { signedIn: false },
  )

export const register = (username: string, email: string, password: string) =>
  call<{ message: string }>(
    'POST',
    '/api/register',
    { username, email, password, timezone: deviceTimeZone() },
    { signedIn: false },
  )

export const currentUser = () => call<User>('GET', '/api/user')

export const updateUser = (changes: {
  username?: string
  email?: string
  password?: string
  timezone?: string
}) => call<User>('PATCH', '/api/user', changes)

export const changePassword = (current: string, password: string) =>
  call<{ token: string }>('POST', '/api/user/password', { current, password })

export const deleteAccount = (confirm: {
  password?: string
  confirm?: string
}) => call<undefined>('DELETE', '/api/user', confirm)

/** Downloads everything stored about the account as a JSON file. */
export async function exportAccount() {
  const response = await fetch(`${API_URL}/api/user/export`, {
    headers: { Authorization: `Bearer ${session.get()}` },
  })
  if (!response.ok) throw new Error("Couldn't prepare your export.")
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await response.blob())
  link.download = 'takostreak-export.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

/**
 * Where to send the browser to sign in with a provider. It's a navigation,
 * not a fetch, so the server can tie the sign-in to this browser with a cookie.
 */
export const providerStartUrl = (provider: 'google' | 'apple') =>
  `${API_URL}/oauth/start/${provider}`

/* ---------- Habits ---------- */

export const listHabits = (archived = false) =>
  call<{ today: string; habits: Array<Habit> }>(
    'GET',
    `/api/habits${archived ? '?archived=1' : ''}`,
  )

export const getHabit = (id: number) =>
  call<HabitDetail>('GET', `/api/habits/${id}`)

export const createHabit = (input: HabitInput) =>
  call<Habit>('POST', '/api/habits', input)

export const updateHabit = (id: number, input: HabitInput) =>
  call<Habit>('PATCH', `/api/habits/${id}`, input)

export const deleteHabit = (id: number) =>
  call<undefined>('DELETE', `/api/habits/${id}`)

export const reorderHabits = (ids: Array<number>) =>
  call<undefined>('PUT', '/api/habits/order', { ids })

/** Sets a day's progress: no fields marks it done, `count: 0` clears it. */
export const checkIn = (
  id: number,
  day: string,
  progress: { count?: number; note?: string } = {},
) => call<Habit>('PUT', `/api/habits/${id}/checkins/${day}`, progress)

export const clearCheckIn = (id: number, day: string) =>
  call<Habit>('DELETE', `/api/habits/${id}/checkins/${day}`)

export const shareHabit = (id: number, friendId: number) =>
  call<{ message: string }>('POST', `/api/habits/${id}/share`, { friendId })

export const leaveShare = (id: number) =>
  call<Habit>('DELETE', `/api/habits/${id}/share`)

/* ---------- Friends ---------- */

export const listFriends = () =>
  call<{ friends: Array<Friend>; requests: Array<ShareRequest> }>(
    'GET',
    '/api/friends',
  )

export const createInvite = () =>
  call<{ token: string; url: string; expiresAt: string }>(
    'POST',
    '/api/friends/invites',
  )

export const readInvite = (token: string) =>
  call<{ from: Friend; self: boolean }>('GET', `/api/friends/invites/${token}`)

export const acceptInvite = (token: string) =>
  call<{ friend: Friend }>('POST', `/api/friends/invites/${token}/accept`)

export const removeFriend = (id: number) =>
  call<undefined>('DELETE', `/api/friends/${id}`)

export const acceptShare = (id: number) =>
  call<Habit>('POST', `/api/friends/requests/${id}/accept`)

export const declineShare = (id: number) =>
  call<undefined>('DELETE', `/api/friends/requests/${id}`)

/* ---------- Reminders ---------- */

export const pushKey = () => call<{ publicKey: string }>('GET', '/api/push/key')

export const savePushSubscription = (subscription: PushSubscriptionJSON) =>
  call<{ message: string }>('POST', '/api/push/subscriptions', subscription)

export const deletePushSubscription = (endpoint: string) =>
  call<undefined>('DELETE', '/api/push/subscriptions', { endpoint })
