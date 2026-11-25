import { createFileRoute } from '@tanstack/react-router'
import HabitDetail from '@/components/app/HabitDetail'

export const Route = createFileRoute('/app/habits/$id')({
  component: Detail,
})

function Detail() {
  const { id } = Route.useParams()
  return <HabitDetail key={id} id={Number(id)} />
}
