import { lazy, Suspense, useSyncExternalStore } from 'react'
import { Account } from './Account'
import { authClient } from './auth'
import { Courses } from './Courses'
import { SignIn } from './SignIn'
import { Card } from './ui'

const Ask = lazy(() => import('./Ask'))
const CourseMap = lazy(() => import('./CourseMap'))
const SourceText = lazy(() => import('./SourceText'))

export default function App() {
  const { data, isPending } = authClient.useSession()
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash)

  if (isPending) return <Card>Loading…</Card>
  if (!data) return <SignIn />
  if (hash === '#/account') return <Account key={data.user.id} />

  const [, courseId, sourceId, page, ord] =
    hash.match(/^#\/courses\/([^/]+)(?:\/files\/([^/]+)(?:\/(\d+)\/(\d+))?)?$/) ?? []
  if (sourceId) {
    return (
      <Suspense fallback={<Card wide>Loading…</Card>}>
        <SourceText
          key={sourceId}
          courseId={courseId}
          sourceId={sourceId}
          found={page ? { page: Number(page), ord: Number(ord) } : undefined}
        />
      </Suspense>
    )
  }
  const [, askCourseId, conversationId] = hash.match(/^#\/courses\/([^/]+)\/ask\/([^/]+)$/) ?? []
  if (conversationId) {
    return (
      <Suspense fallback={<Card wide>Loading…</Card>}>
        <Ask key={conversationId} courseId={askCourseId} conversationId={conversationId} />
      </Suspense>
    )
  }
  const [, mapCourseId] = hash.match(/^#\/courses\/([^/]+)\/map$/) ?? []
  if (mapCourseId) {
    return (
      <Suspense fallback={<Card wide>Loading…</Card>}>
        <CourseMap key={mapCourseId} courseId={mapCourseId} />
      </Suspense>
    )
  }
  return <Courses key={data.user.id} openId={courseId} />
}

function onHashChange(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
