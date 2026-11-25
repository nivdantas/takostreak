import { createFileRoute } from '@tanstack/react-router'
import HabitEditor from '@/components/app/HabitEditor'

export const Route = createFileRoute('/app/new')({
  component: () => <HabitEditor />,
})
