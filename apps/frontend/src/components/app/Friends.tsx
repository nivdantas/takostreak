import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  acceptShare,
  createInvite,
  declineShare,
  listFriends,
  removeFriend,
} from '../../../api/api'
import type { Friend, ShareRequest } from '../../../api/api'
import TakoPet from '@/components/ui/TakoPet'
import { play } from '@/lib/sound'
import { habitsStore, requests as requests_, toast } from '@/lib/store'

const fail = (reason: unknown) => {
  play('error', { throttleMs: 0 })
  toast(
    reason instanceof Error ? reason.message : 'Something went wrong.',
    'error',
  )
}

export default function Friends() {
  const navigate = useNavigate()
  const [friends, setFriends] = useState<Array<Friend> | null>(null)
  const [requests, setRequests] = useState<Array<ShareRequest>>([])
  const [invite, setInvite] = useState<{
    url: string
    expiresAt: string
  } | null>(null)

  const load = () =>
    listFriends()
      .then((data) => {
        setFriends(data.friends)
        setRequests(data.requests)
        requests_.set(data.requests.length)
      })
      .catch(fail)
  useEffect(() => {
    void load()
  }, [])

  const makeInvite = async () => {
    try {
      setInvite(await createInvite())
      play('hello', { throttleMs: 0 })
    } catch (reason) {
      fail(reason)
    }
  }
  const sendInvite = async () => {
    if (!invite) return
    const text = 'Keep a streak with me on Tako!'
    // Not every browser has a share sheet, whatever the DOM types say.
    const nativeShare = (navigator as Partial<Navigator>).share
    if (nativeShare) {
      await nativeShare
        .call(navigator, { title: 'Tako', text, url: invite.url })
        .catch(() => {})
      return
    }
    await navigator.clipboard.writeText(invite.url)
    toast('Invite link copied.')
  }
  const accept = async (request: ShareRequest) => {
    try {
      const habit = await acceptShare(request.id)
      drop(request)
      habitsStore.put(habit)
      play('success', { throttleMs: 0 })
      toast(
        `You and ${request.from.username} are keeping "${habit.name}" together.`,
      )
      await navigate({
        to: '/app/habits/$id',
        params: { id: String(habit.id) },
      })
    } catch (reason) {
      fail(reason)
    }
  }
  const drop = (request: ShareRequest) =>
    setRequests((list) => {
      const next = list.filter((item) => item.id !== request.id)
      requests_.set(next.length)
      return next
    })
  const decline = async (request: ShareRequest) => {
    try {
      await declineShare(request.id)
      drop(request)
    } catch (reason) {
      fail(reason)
    }
  }
  const unfriend = async (friend: Friend) => {
    if (
      !window.confirm(
        `Remove ${friend.username}? Streaks you share will stop being shared.`,
      )
    )
      return
    try {
      await removeFriend(friend.id)
      setFriends((list) => (list ?? []).filter((item) => item.id !== friend.id))
      void habitsStore.load(true)
    } catch (reason) {
      fail(reason)
    }
  }

  return (
    <main className="app-page container friends">
      <div className="page-head">
        <div>
          <p className="eyebrow">Friends</p>
          <h1>
            Streaks are easier <em>together.</em>
          </h1>
        </div>
      </div>

      {requests.length > 0 && (
        <section className="detail-section">
          <div className="section-label">
            <span>Invitations</span>
          </div>
          <ul className="request-list">
            {requests.map((request) => (
              <li key={request.id}>
                <span className="request-emoji" aria-hidden="true">
                  {request.habit.emoji}
                </span>
                <div>
                  <strong>{request.from.username}</strong> wants to keep{' '}
                  <strong>{request.habit.name}</strong> together.
                  <small>
                    A shared streak only grows on days you both check in.
                  </small>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => accept(request)}
                  >
                    Join
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => decline(request)}
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="detail-section invite-card">
        <TakoPet
          label="Poke Tako"
          look={{ color: 'sky', accessory: 'bow' }}
          stage="sprout"
          mood="happy"
        />
        <div>
          <h2>
            Invite a <em>friend.</em>
          </h2>
          <p className="lead">
            Send them a link. Once they’re in, you can share any habit and keep
            the streak alive together.
          </p>
          {invite ? (
            <div className="invite-link">
              <input
                readOnly
                value={invite.url}
                aria-label="Invite link"
                onFocus={(event) => event.target.select()}
              />
              <button
                type="button"
                className="button button-small"
                onClick={sendInvite}
              >
                {(navigator as Partial<Navigator>).share ? 'Share' : 'Copy'}
              </button>
              <small>Works for a week.</small>
            </div>
          ) : (
            <button type="button" className="button" onClick={makeInvite}>
              Create an invite link
            </button>
          )}
        </div>
      </section>

      <section className="detail-section">
        <div className="section-label">
          <span>Your friends</span>
          <span>{friends?.length ?? 0}</span>
        </div>
        {friends === null ? (
          <p className="empty">Looking around…</p>
        ) : friends.length === 0 ? (
          <p className="hint">No friends yet. Invite one above.</p>
        ) : (
          <ul className="friend-list">
            {friends.map((friend) => (
              <li key={friend.id}>
                <span className="avatar" aria-hidden="true">
                  {friend.username.slice(0, 1).toUpperCase()}
                </span>
                <strong>{friend.username}</strong>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => unfriend(friend)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
