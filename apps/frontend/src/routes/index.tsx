import { createFileRoute } from '@tanstack/react-router'
import Header from '@/components/home/Header'
import Main from '@/components/home/Main'

export const Route = createFileRoute('/')({
  component: App,
})

function App() {
  return (
    <>
      <Header />
      <Main />
    </>
  )
}
