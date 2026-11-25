import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  SignedOutError,
  acceptInvite,
  readInvite,
  session,
} from '../../../api/api'
import type { Friend } from '../../../api/api'
import Header from '@/components/home/Header'
import TakoPet from '@/components/ui/TakoPet'
import { play } from '@/lib/sound'

export const PENDING_INVITE = 'tako-invite'

/** Someone's invite link. Visitors sign in first, then land back here. */
export default function Invite({ token }: { token: string }) {
  const navigate = useNavigate()
  const [from, setFrom] = useState<Friend | null>(null)
  const [self, setSelf] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!session.get()) {
      sessionStorage.setItem(PENDING_INVITE, token)
      void navigate({ to: '/login' })
      return
    }
    readInvite(token)
      .then((invite) => {
        setFrom(invite.from)
        setSelf(invite.self)
        if (invite.self) sessionStorage.removeItem(PENDING_INVITE)
      })
      .catch((reason: unknown) => {
        // An expired session: sign in again and come back to this invite.
        if (reason instanceof SignedOutError) {
          sessionStorage.setItem(PENDING_INVITE, token)
          void navigate({ to: '/login' })
          return
        }
        sessionStorage.removeItem(PENDING_INVITE)
        setError(
          reason instanceof Error ? reason.message : 'This invite isn’t valid.',
        )
      })
  }, [navigate, token])

  const accept = async () => {
    setPending(true)
    try {
      await acceptInvite(token)
      sessionStorage.removeItem(PENDING_INVITE)
      play('success', { throttleMs: 0 })
      await navigate({ to: '/app/friends' })
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Something went wrong.',
      )
      play('error', { throttleMs: 0 })
      setPending(false)
    }
  }

  return (
    <>
      <Header minimal />
      <main className="auth container">
        <div className="auth-card">
          <TakoPet
            className="auth-pet"
            mood={error ? 'sad' : 'happy'}
            label="Poke Tako"
            look={{ color: 'sky' }}
          />
          {error ? (
            <>
              <h1>
                That invite <em>wandered off.</em>
              </h1>
              <p className="lead">{error}</p>
              <Link to="/app" className="button button-wide">
                Go to Tako
              </Link>
            </>
          ) : self ? (
            <>
              <h1>
                This is <em>your invite.</em>
              </h1>
              <p className="lead">
                Send the link to a friend so they can join you.
              </p>
              <Link to="/app/friends" className="button button-wide">
                Back to friends
              </Link>
            </>
          ) : (
            <>
              <p className="eyebrow">An invitation</p>
              <h1>
                {from ? from.username : 'Someone'} wants to{' '}
                <em>streak with you.</em>
              </h1>
              <p className="lead">
                Become friends, then keep any habit going together. Shared
                streaks only grow on days you both show up.
              </p>
              <button
                type="button"
                className="button button-wide"
                disabled={!from || pending}
                onClick={accept}
              >
                {pending ? 'One moment…' : 'Accept'}
              </button>
            </>
          )}
        </div>
      </main>
    </>
  )
}
