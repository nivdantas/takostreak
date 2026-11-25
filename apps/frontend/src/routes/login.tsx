import { createFileRoute } from '@tanstack/react-router'
import Main from '@/components/login/Main'

export const Route = createFileRoute('/login')({
  component: RouteComponent,
})

function RouteComponent() {
  return <Main />
}
