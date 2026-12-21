import { useSyncExternalStore } from 'react'
import { Account } from './Account'
import { authClient } from './auth'
import { Courses } from './Courses'
import { SignIn } from './SignIn'
import { Card } from './ui'

export default function App() {
  const { data, isPending } = authClient.useSession()
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash)

  if (isPending) return <Card>Loading…</Card>
  if (!data) return <SignIn />
  if (hash === '#/account') return <Account key={data.user.id} />
  return <Courses key={data.user.id} openId={hash.match(/^#\/courses\/(.+)$/)?.[1]} />
}

function onHashChange(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
