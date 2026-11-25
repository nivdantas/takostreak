import { useEffect } from 'react'
import { Link, Outlet, useNavigate } from '@tanstack/react-router'
import {
  SignedOutError,
  deviceTimeZone,
  listFriends,
  updateUser,
} from '../../../api/api'
import Celebration from './Celebration'
import Toasts from './Toasts'
import SiteControls from '@/components/ui/SiteControls'
import { claimPush } from '@/lib/push'
import {
  habitsStore,
  requests as requests_,
  useRequestCount,
} from '@/lib/store'

const tabs = [
  {
    to: '/app',
    label: 'Today',
    icon: 'M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z',
  },
  {
    to: '/app/friends',
    label: 'Friends',
    icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M19 15c2 .6 3 2.5 3 6',
  },
  {
    to: '/app/settings',
    label: 'Settings',
    icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.4 7.4 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.4 7.4 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  },
] as const

const ZONE_KEY = 'tako-device-zone'

/** The device's zone, when it differs from the one last sent to the server. */
function movedZone() {
  const zone = deviceTimeZone()
  try {
    return localStorage.getItem(ZONE_KEY) === zone ? null : zone
  } catch {
    return zone
  }
}

/** The signed-in app: header, tabs, and the current page. */
export default function AppShell() {
  const navigate = useNavigate()
  const requests = useRequestCount()

  useEffect(() => {
    let active = true
    const signedOut = (reason: unknown) => {
      if (active && reason instanceof SignedOutError)
        void navigate({ to: '/login' })
    }
    const start = async () => {
      // Follow the user to a new time zone before loading, so "today" is right.
      // A zone picked by hand in Settings stays until the device itself moves.
      const zone = movedZone()
      if (zone) {
        await updateUser({ timezone: zone })
          .then(() => localStorage.setItem(ZONE_KEY, zone))
          .catch(() => {})
        await habitsStore.load(true)
      } else await habitsStore.load()
    }
    start().catch(signedOut)
    const refreshFriends = () =>
      listFriends()
        .then((data) => requests_.set(data.requests.length))
        .catch(() => {})
    void refreshFriends()
    void claimPush()
    // A tab left open overnight, or brought back from the background, catches up.
    const wake = () => {
      if (document.visibilityState !== 'visible') return
      habitsStore.refreshIfStale().catch(signedOut)
      void refreshFriends()
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
    }
  }, [navigate])

  return (
    <>
      <header className="site-header app-header">
        <div className="container nav-inner">
          <Link to="/app" className="wordmark" aria-label="Tako, today">
            <img src="/tako-256.png" alt="" width={36} height={36} />
            <span>
              tako<i>.</i>
            </span>
          </Link>
          <nav className="app-tabs" aria-label="App">
            {tabs.map((tab) => (
              <Link
                key={tab.to}
                to={tab.to}
                activeOptions={{ exact: tab.to === '/app' }}
                className="app-tab"
                activeProps={{ 'aria-current': 'page' }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d={tab.icon} />
                </svg>
                <span>{tab.label}</span>
                {tab.to === '/app/friends' && requests > 0 && (
                  <b
                    className="tab-badge"
                    aria-label={`${requests} invitations`}
                  >
                    {requests}
                  </b>
                )}
              </Link>
            ))}
          </nav>
          <SiteControls />
        </div>
      </header>
      <Outlet />
      <Toasts />
      <Celebration />
    </>
  )
}
