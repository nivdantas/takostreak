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

async function call<T>(method: string, path: string, body?: unknown) {
  const token = session.get()
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error("Couldn't reach Tako. Check your connection and try again.")
  }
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

export interface Habit {
  id: number
  name: string
  streak: number
  /** The seven days ending today, oldest first. */
  week: Array<boolean>
  doneToday: boolean
}

/** The visitor's own calendar day, which is what a streak is measured in. */
export function localDay(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const login = (email: string, password: string) =>
  call<{ token: string }>('POST', '/api/login', { email, password })

export const register = (username: string, email: string, password: string) =>
  call<{ message: string }>('POST', '/api/register', {
    username,
    email,
    password,
  })

export const currentUser = () =>
  call<{ username: string; email: string }>('GET', '/api/user')

export const listHabits = () =>
  call<{ today: string; habits: Array<Habit> }>(
    'GET',
    `/api/habits?today=${localDay()}`,
  )

export const createHabit = (name: string) =>
  call<Habit>('POST', `/api/habits?today=${localDay()}`, { name })

export const deleteHabit = (id: number) =>
  call<unknown>('DELETE', `/api/habits/${id}`)

export const setCheckin = (id: number, done: boolean) =>
  call<Habit>(
    done ? 'PUT' : 'DELETE',
    `/api/habits/${id}/checkins/${localDay()}`,
  )

/** Asks the backend for the Google consent screen address. */
export const googleSignInUrl = () => call<{ url: string }>('POST', '/request')
