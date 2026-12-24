import { lazy, Suspense, useSyncExternalStore } from 'react'
import { Account } from './Account'
import { authClient } from './auth'
import { Courses } from './Courses'
import { SignIn } from './SignIn'
import { Card } from './ui'

const CourseMap = lazy(() => import('./CourseMap'))

export default function App() {
  const { data, isPending } = authClient.useSession()
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash)

  if (isPending) return <Card>Loading…</Card>
  if (!data) return <SignIn />
  if (hash === '#/account') return <Account key={data.user.id} />

  const [, mapCourseId] = hash.match(/^#\/courses\/([^/]+)\/map$/) ?? []
  if (mapCourseId) {
    return (
      <Suspense fallback={<Card wide>Loading…</Card>}>
        <CourseMap key={mapCourseId} courseId={mapCourseId} />
      </Suspense>
    )
  }

  const [, courseId, conversationId, sourceId, page, ord, settings] =
    hash.match(
      /^#\/courses\/([^/]+)(?:\/ask\/([^/]+)|\/files\/([^/]+)(?:\/(\d+)\/(\d+))?|\/(settings))?$/,
    ) ?? []
  const found = page ? { page: Number(page), ord: Number(ord) } : undefined
  return (
    <Courses
      key={data.user.id}
      openId={courseId}
      view={{ conversationId, sourceId, found, isSettings: settings !== undefined }}
    />
  )
}

function onHashChange(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
