import { Link } from '@tanstack/react-router'
import { session } from '../../../api/api'
import type { ReactNode } from 'react'
import SiteControls from '@/components/ui/SiteControls'

/** Shared top bar. `minimal` drops the account links; children add page actions. */
const Header = ({
  minimal = false,
  children,
}: {
  minimal?: boolean
  children?: ReactNode
}) => {
  const signedIn = Boolean(session.get())
  return (
    <header className="site-header">
      <div className="container nav-inner">
        <Link to="/" className="wordmark" aria-label="Tako, home">
          <img src="/tako-256.png" alt="" width={40} height={40} />
          <span>
            tako<i>.</i>
          </span>
        </Link>
        <nav aria-label="Account">
          {children}
          {!minimal && signedIn && (
            <Link to="/app" className="button button-small">
              Open Tako
            </Link>
          )}
          {!minimal && !signedIn && (
            <>
              <Link to="/login" className="nav-link">
                Login
              </Link>
              <Link to="/register" className="button button-small">
                Sign up
              </Link>
            </>
          )}
          <SiteControls />
        </nav>
      </div>
    </header>
  )
}

export default Header
