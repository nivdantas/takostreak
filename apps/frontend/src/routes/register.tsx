import { createFileRoute } from '@tanstack/react-router'
import Main from '@/components/register/Main'

export const Route = createFileRoute('/register')({
  component: RouteComponent,
})

function RouteComponent() {
  return <Main />
}
