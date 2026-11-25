import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { login, providerStartUrl, register, session } from '../../../api/api'
import type { FormEvent } from 'react'
import { PENDING_INVITE } from '@/components/app/Invite'
import Header from '@/components/home/Header'
import TakoPet from '@/components/ui/TakoPet'
import { play } from '@/lib/sound'
import { habitsStore } from '@/lib/store'

/** Sign in and sign up share one form; Tako looks away while you type a password. */
function providerError(code: string) {
  if (code === 'exists')
    return 'An account with this email already exists. Sign in with your password instead.'
  if (code.endsWith('-unavailable'))
    return `${code.startsWith('apple') ? 'Apple' : 'Google'} sign-in isn't set up on this server yet.`
  return `${code === 'apple' ? 'Apple' : 'Google'} sign-in didn't work. Please try again.`
}

export default function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const signUp = mode === 'register'
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [hidden, setHidden] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [cheer, setCheer] = useState(0)

  /** A new session never sees the previous account's habits. */
  const startSession = (token: string) => {
    session.set(token)
    habitsStore.reset()
  }

  /** After signing in, finish accepting an invite if one is waiting. */
  const enter = async () => {
    const invite = sessionStorage.getItem(PENDING_INVITE)
    if (invite)
      await navigate({ to: '/invite/$token', params: { token: invite } })
    else await navigate({ to: '/app' })
  }

  // Google and Apple return here with the session, or an error, in the fragment.
  useEffect(() => {
    const result = new URLSearchParams(window.location.hash.slice(1))
    if (!result.has('token') && !result.has('error')) return
    history.replaceState(null, '', window.location.pathname)
    const token = result.get('token')
    if (!token) return setError(providerError(result.get('error') ?? ''))
    startSession(token)
    void enter()
    // `enter` only reads stable values.
  }, [navigate])

  const fail = (reason: unknown) => {
    setError(reason instanceof Error ? reason.message : 'Something went wrong.')
    play('error', { throttleMs: 0 })
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    setError('')
    setNotice('')
    try {
      if (signUp) {
        // New accounts go straight in.
        await register(username, email, password)
        setNotice('Account created. Welcome!')
        setCheer((value) => value + 1)
      }
      const { token } = await login(email, password)
      startSession(token)
      play('success', { throttleMs: 0 })
      await enter()
    } catch (reason) {
      fail(reason)
    } finally {
      setPending(false)
    }
  }
  const provider = (name: 'google' | 'apple') => {
    setError('')
    window.location.href = providerStartUrl(name)
  }

  return (
    <>
      <Header minimal />
      <main className="auth container">
        <div className="auth-card">
          <TakoPet
            className="auth-pet"
            mood={hidden ? 'shy' : notice ? 'happy' : 'idle'}
            cheer={cheer}
            label="Poke Tako"
          />
          <p className="eyebrow">{signUp ? 'New here' : 'Welcome back'}</p>
          <h1>
            {signUp ? 'Start a ' : 'Pick up your '}
            <em>streak.</em>
          </h1>
          <form onSubmit={submit}>
            {signUp && (
              <label>
                <span>Name</span>
                <input
                  type="text"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="nickname"
                  required
                />
              </label>
            )}
            <label>
              <span>Email address</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onFocus={() => setHidden(true)}
                onBlur={() => setHidden(false)}
                autoComplete={signUp ? 'new-password' : 'current-password'}
                minLength={signUp ? 8 : undefined}
                required
              />
            </label>
            {error && (
              <p className="form-message" role="alert">
                <span aria-hidden="true">!</span> {error}
              </p>
            )}
            {notice && (
              <p className="form-message" role="status">
                <span aria-hidden="true">✓</span> {notice}
              </p>
            )}
            <button
              type="submit"
              className="button button-wide"
              disabled={pending}
            >
              {pending ? 'One moment…' : signUp ? 'Sign up' : 'Sign in'}
            </button>
          </form>
          <p className="divider">
            <span>or</span>
          </p>
          <div className="providers">
            <button
              type="button"
              className="button button-apple button-wide"
              onClick={() => provider('apple')}
            >
              <svg
                width="16"
                height="18"
                viewBox="0 0 16 19"
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M13.3 10.1c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.2-2.8.8-3.5.8-.7 0-1.8-.8-3-.8C3.9 4.9 2.4 5.8 1.6 7.2c-1.7 2.9-.4 7.2 1.2 9.6.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.1.8 1.3 0 2.1-1.2 2.9-2.3.9-1.3 1.3-2.6 1.3-2.7 0 0-2.6-1-2.6-4.1Zm-2.4-7c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3Z"
                />
              </svg>
              Continue with Apple
            </button>
            <button
              type="button"
              className="button button-outline button-wide"
              onClick={() => provider('google')}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              Continue with Google
            </button>
          </div>
          <p className="auth-switch">
            {signUp
              ? 'Already have a Tako account?'
              : "Don't have a Tako account?"}{' '}
            <Link to={signUp ? '/login' : '/register'} className="text-link">
              {signUp ? 'Sign in' : 'Create one'}
            </Link>
          </p>
        </div>
      </main>
    </>
  )
}
