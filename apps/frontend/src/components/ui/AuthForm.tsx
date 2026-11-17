import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { googleSignInUrl, login, register, session } from '../../../api/api'
import type { FormEvent } from 'react'
import Header from '@/components/home/Header'
import TakoPet from '@/components/ui/TakoPet'
import { play } from '@/lib/sound'

/** Sign in and sign up share one form; Tako looks away while you type a password. */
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

  // Google sign-in returns here with the session, or an error, in the fragment.
  useEffect(() => {
    const result = new URLSearchParams(window.location.hash.slice(1))
    if (!result.has('token') && !result.has('error')) return
    history.replaceState(null, '', window.location.pathname)
    const token = result.get('token')
    if (!token) return setError("Google sign-in didn't work. Please try again.")
    session.set(token)
    void navigate({ to: '/app' })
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
        await register(username, email, password)
        setNotice('Account created. You can sign in now.')
        setCheer((value) => value + 1)
        play('success', { throttleMs: 0 })
        await navigate({ to: '/login' })
      } else {
        const { token } = await login(email, password)
        session.set(token)
        play('success', { throttleMs: 0 })
        await navigate({ to: '/app' })
      }
    } catch (reason) {
      fail(reason)
    } finally {
      setPending(false)
    }
  }
  const google = async () => {
    setError('')
    try {
      window.location.href = (await googleSignInUrl()).url
    } catch (reason) {
      fail(reason)
    }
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
          {!signUp && (
            <>
              <p className="divider">
                <span>or</span>
              </p>
              <button
                type="button"
                className="button button-outline button-wide"
                onClick={google}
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
            </>
          )}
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
