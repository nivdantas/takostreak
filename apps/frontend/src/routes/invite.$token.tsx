import { createFileRoute } from '@tanstack/react-router'
import Invite from '@/components/app/Invite'

export const Route = createFileRoute('/invite/$token')({
  component: InvitePage,
})

function InvitePage() {
  const { token } = Route.useParams()
  return <Invite token={token} />
}
