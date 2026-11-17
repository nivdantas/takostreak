import { createFileRoute, redirect } from '@tanstack/react-router'
import { session } from '../../api/api'
import Dashboard from '@/components/app/Dashboard'

export const Route = createFileRoute('/app')({
  // Streaks are personal: visitors without a session go to sign in.
  beforeLoad: () => {
    if (!session.get()) throw redirect({ to: '/login' })
  },
  component: Dashboard,
})
