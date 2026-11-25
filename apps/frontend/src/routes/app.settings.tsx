import { createFileRoute } from '@tanstack/react-router'
import Settings from '@/components/app/Settings'

export const Route = createFileRoute('/app/settings')({
  component: Settings,
})
