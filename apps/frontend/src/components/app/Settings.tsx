import { useEffect, useState, useSyncExternalStore } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  changePassword,
  currentUser,
  deleteAccount,
  deleteHabit,
  deviceTimeZone,
  exportAccount,
  listHabits,
  session,
  updateHabit,
  updateUser,
} from '../../../api/api'
import type { FormEvent, ReactNode } from 'react'
import type { Habit, User } from '../../../api/api'
import type { PushStatus } from '@/lib/push'
import { disablePush, enablePush, pushStatus } from '@/lib/push'
import { isMuted, play, setMuted, subscribeMuted } from '@/lib/sound'
import { habitsStore, toast } from '@/lib/store'

const fail = (reason: unknown) => {
  play('error', { throttleMs: 0 })
  toast(
    reason instanceof Error ? reason.message : 'Something went wrong.',
    'error',
  )
}

const zones = (() => {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return [deviceTimeZone()]
  }
})()

const PUSH_COPY: Record<PushStatus, string> = {
  on: 'On for this browser.',
  off: 'Off for this browser.',
  denied: 'Blocked in this browser’s site settings.',
  unsupported: 'This browser can’t show reminders. The iPhone app can.',
  unavailable: 'Reminders aren’t set up on this server yet.',
}

export default function Settings() {
  const navigate = useNavigate()
  const [user, setUser] = useState<User | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [zone, setZone] = useState('')
  const [push, setPush] = useState<PushStatus>('off')
  const [archived, setArchived] = useState<Array<Habit>>([])
  const [confirm, setConfirm] = useState('')
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false)

  useEffect(() => {
    currentUser()
      .then((loaded) => {
        setUser(loaded)
        setName(loaded.username)
        setEmail(loaded.email ?? '')
        setZone(loaded.timezone)
      })
      .catch(fail)
    void pushStatus().then(setPush)
    listHabits(true)
      .then((data) => setArchived(data.habits))
      .catch(() => {})
  }, [])

  if (!user)
    return (
      <main className="app-page container">
        <p className="empty">Opening your settings…</p>
      </main>
    )

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const changes: Parameters<typeof updateUser>[0] = {
        username: name,
        timezone: zone,
      }
      if (email && email !== user.email)
        Object.assign(changes, { email, password: emailPassword })
      const updated = await updateUser(changes)
      // A new zone moves "today", so the habits reload in it.
      if (updated.timezone !== user.timezone) void habitsStore.load(true)
      setUser(updated)
      setEmailPassword('')
      play('hello', { throttleMs: 0 })
      toast('Profile saved.')
    } catch (reason) {
      fail(reason)
    }
  }
  const savePassword = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const { token } = await changePassword(current, next)
      session.set(token)
      setCurrent('')
      setNext('')
      setUser({ ...user, hasPassword: true })
      play('success', { throttleMs: 0 })
      toast('Password saved. Other devices were signed out.')
    } catch (reason) {
      fail(reason)
    }
  }
  const togglePush = async () => {
    try {
      const status = push === 'on' ? await disablePush() : await enablePush()
      setPush(status)
      if (status === 'on') toast('Reminders are on for this browser.')
    } catch (reason) {
      fail(reason)
    }
  }
  const restore = async (habit: Habit) => {
    try {
      const restored = await updateHabit(habit.id, { archived: false })
      habitsStore.put(restored)
      setArchived((list) => list.filter((item) => item.id !== habit.id))
      toast(`${habit.name} is back.`)
    } catch (reason) {
      fail(reason)
    }
  }
  const destroy = async (habit: Habit) => {
    if (!window.confirm(`Delete "${habit.name}" and all of its check-ins?`))
      return
    try {
      await deleteHabit(habit.id)
      setArchived((list) => list.filter((item) => item.id !== habit.id))
    } catch (reason) {
      fail(reason)
    }
  }
  const signOut = async () => {
    // Stop this browser's reminders before the session that owns them ends.
    await disablePush().catch(() => {})
    session.clear()
    habitsStore.reset()
    await navigate({ to: '/' })
  }
  const removeAccount = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await deleteAccount(
        user.hasPassword ? { password: confirm } : { confirm },
      )
      const registration = await navigator.serviceWorker
        .getRegistration('/sw.js')
        .catch(() => undefined)
      await (await registration?.pushManager.getSubscription())?.unsubscribe()
      session.clear()
      habitsStore.reset()
      await navigate({ to: '/' })
    } catch (reason) {
      fail(reason)
    }
  }

  return (
    <main className="app-page container settings">
      <div className="page-head">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>
            Your <em>account.</em>
          </h1>
        </div>
      </div>

      <Section title="Profile">
        <form className="settings-form" onSubmit={saveProfile}>
          <label>
            <span>Name</span>
            <input
              value={name}
              maxLength={60}
              required
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span>Email</span>
            <input
              type="email"
              value={email}
              placeholder={
                user.email ? undefined : 'Hidden by Apple. Add one if you like.'
              }
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {user.hasPassword && email !== (user.email ?? '') && (
            <label>
              <span>Current password, to change your email</span>
              <input
                type="password"
                value={emailPassword}
                autoComplete="current-password"
                required
                onChange={(event) => setEmailPassword(event.target.value)}
              />
            </label>
          )}
          <label>
            <span>Time zone</span>
            <select
              value={zone}
              onChange={(event) => setZone(event.target.value)}
            >
              {!zones.includes(zone) && <option value={zone}>{zone}</option>}
              {zones.map((item) => (
                <option key={item} value={item}>
                  {item.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">
            Days and reminders follow this zone. It updates when you open Tako
            somewhere new.
          </p>
          <button type="submit" className="button button-small">
            Save profile
          </button>
        </form>
      </Section>

      <Section title={user.hasPassword ? 'Password' : 'Add a password'}>
        <form className="settings-form" onSubmit={savePassword}>
          {!user.hasPassword && (
            <p className="hint">
              You sign in with {user.providers.apple ? 'Apple' : 'Google'}. A
              password lets you sign in with your email too.
            </p>
          )}
          {user.hasPassword && (
            <label>
              <span>Current password</span>
              <input
                type="password"
                value={current}
                autoComplete="current-password"
                required
                onChange={(event) => setCurrent(event.target.value)}
              />
            </label>
          )}
          <label>
            <span>New password</span>
            <input
              type="password"
              value={next}
              minLength={8}
              autoComplete="new-password"
              required
              onChange={(event) => setNext(event.target.value)}
            />
          </label>
          <button type="submit" className="button button-small">
            Save password
          </button>
        </form>
      </Section>

      <Section title="Reminders and sound">
        <div className="settings-row">
          <div>
            <strong>Browser reminders</strong>
            <p className="hint">{PUSH_COPY[push]}</p>
          </div>
          <button
            type="button"
            className="switch-button"
            role="switch"
            aria-checked={push === 'on'}
            disabled={
              push === 'unsupported' ||
              push === 'denied' ||
              push === 'unavailable'
            }
            onClick={togglePush}
          >
            <i />
            <span className="sr-only">Browser reminders</span>
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Interface sounds</strong>
            <p className="hint">Little ticks and chimes as you check in.</p>
          </div>
          <button
            type="button"
            className="switch-button"
            role="switch"
            data-sound="none"
            aria-checked={!muted}
            onClick={() => {
              setMuted(!muted)
              if (muted) play('hello', { throttleMs: 0 })
            }}
          >
            <i />
            <span className="sr-only">Interface sounds</span>
          </button>
        </div>
        <p className="hint">
          Set a reminder time on each habit from its edit page.
        </p>
      </Section>

      <Section title="Archived habits">
        {archived.length === 0 ? (
          <p className="hint">
            Nothing archived. Archive a habit to pause it without losing its
            history.
          </p>
        ) : (
          <ul className="friend-list">
            {archived.map((habit) => (
              <li key={habit.id}>
                <span className="avatar" aria-hidden="true">
                  {habit.emoji}
                </span>
                <strong>{habit.name}</strong>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small button-outline"
                    onClick={() => restore(habit)}
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => destroy(habit)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Your data">
        <div className="settings-row">
          <div>
            <strong>Export</strong>
            <p className="hint">
              Every habit, check-in and note, as a JSON file.
            </p>
          </div>
          <button
            type="button"
            className="button button-small button-outline"
            onClick={() => exportAccount().catch(fail)}
          >
            Download
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Sign out</strong>
            <p className="hint">On this browser.</p>
          </div>
          <button
            type="button"
            className="button button-small button-outline"
            onClick={signOut}
          >
            Sign out
          </button>
        </div>
      </Section>

      <Section title="Delete account" danger>
        <form className="settings-form" onSubmit={removeAccount}>
          <p className="hint">
            This deletes your account, every habit and Tako, and your
            friendships. It can’t be undone. Export your data above first if you
            want a copy.
          </p>
          <label>
            <span>
              {user.hasPassword ? 'Your password' : 'Type DELETE to confirm'}
            </span>
            <input
              type={user.hasPassword ? 'password' : 'text'}
              value={confirm}
              autoComplete={user.hasPassword ? 'current-password' : 'off'}
              required
              onChange={(event) => setConfirm(event.target.value)}
            />
          </label>
          <button type="submit" className="button button-small button-danger">
            Delete my account
          </button>
        </form>
      </Section>
    </main>
  )
}

function Section({
  title,
  danger = false,
  children,
}: {
  title: string
  danger?: boolean
  children: ReactNode
}) {
  return (
    <section
      className="detail-section settings-section"
      data-danger={danger || undefined}
    >
      <div className="section-label">
        <span>{title}</span>
      </div>
      {children}
    </section>
  )
}
