import { lazy, Suspense, useSyncExternalStore } from 'react'
import { Account } from './Account'
import { authClient } from './auth'
import { Courses } from './Courses'
import { SignIn } from './SignIn'
import { Page } from './ui'

const CourseMap = lazy(() => import('./CourseMap'))

export default function App() {
  const { data, isPending } = authClient.useSession()
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash)

  if (isPending) return <Page plain={!hash}><p>Loading…</p></Page>
  if (!data) return <SignIn />
  if (hash === '#/account') return <Account key={data.user.id} />

  const [, mapCourseId, mapId] = hash.match(/^#\/courses\/([^/]+)\/maps\/([^/]+)$/) ?? []
  if (mapId) {
    return (
      <Suspense
        fallback={
          <Page wide back={{ label: 'Back to the course', href: `#/courses/${mapCourseId}` }}>
            <p className="p-6">Loading…</p>
          </Page>
        }
      >
        <CourseMap key={mapId} courseId={mapCourseId} mapId={mapId} />
      </Suspense>
    )
  }

  const [, courseId, conversationId, sourceId, page, ord, noteId, settings] =
    hash.match(
      /^#\/courses\/([^/]+)(?:\/ask\/([^/]+)|\/files\/([^/]+)(?:\/(\d+)\/(\d+))?|\/notes\/([^/]+)|\/(settings))?$/,
    ) ?? []
  const found = page ? { page: Number(page), ord: Number(ord) } : undefined
  return (
    <Courses
      key={data.user.id}
      openId={courseId}
      view={{ conversationId, sourceId, found, noteId, isSettings: settings !== undefined }}
    />
  )
}

function onHashChange(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
