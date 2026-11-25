import { createFileRoute, redirect } from '@tanstack/react-router'
import { session } from '../../api/api'
import AppShell from '@/components/app/AppShell'

export const Route = createFileRoute('/app')({
  // Streaks are personal: visitors without a session go to sign in.
  beforeLoad: () => {
    if (!session.get()) throw redirect({ to: '/login' })
  },
  component: AppShell,
})
