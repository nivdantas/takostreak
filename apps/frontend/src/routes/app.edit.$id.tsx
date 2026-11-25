import { createFileRoute } from '@tanstack/react-router'
import HabitEditor from '@/components/app/HabitEditor'

export const Route = createFileRoute('/app/edit/$id')({
  component: Edit,
})

function Edit() {
  const { id } = Route.useParams()
  return <HabitEditor key={id} id={Number(id)} />
}
