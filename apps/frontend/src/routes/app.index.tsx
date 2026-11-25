import { createFileRoute } from '@tanstack/react-router'
import Today from '@/components/app/Today'

export const Route = createFileRoute('/app/')({
  component: Today,
})
