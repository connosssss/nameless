import { Account } from './Account'
import { authClient } from './auth'
import { SignIn } from './SignIn'
import { Card } from './ui'

export default function App() {
  const { data, isPending } = authClient.useSession()

  if (isPending) return <Card>Loading…</Card>
  return data ? <Account key={data.user.id} /> : <SignIn />
}
