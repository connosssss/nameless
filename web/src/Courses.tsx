import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from './api';
import { CoursePage, type Course, type CourseView } from './CoursePage';
import { ErrorMessage, HeaderLink, Icon, Page, Title } from './ui';

export function Courses({ openId, view }: { openId?: string; view: CourseView }) {
  const [courses, setCourses] = useState<Course[]>();
  const [error, setError] = useState('');

  
  useEffect(() => {
    let ignore = false;
    api<Course[]>('/api/courses').then(
      (courses) => !ignore && setCourses(courses),
      (e) => !ignore && setError(errorText(e)),
    );
    
    return () => {
      ignore = true;
    };
  }, []);

  const page = {
    plain: !openId,
    back: openId ? { label: 'All courses', href: '#' } : undefined,
    actions: <HeaderLink href="#/account">Account</HeaderLink>,
  };

  if (error) return <Page {...page}><ErrorMessage>{error}</ErrorMessage></Page>;
  if (!courses) return <Page {...page}><p>Loading…</p></Page>;

  if (openId) {
    const course = courses.find((course) => course.id === openId);
    if (!course) return <Page {...page}><p>Course not found.</p></Page>;

    return (
      <CoursePage
        key={openId}
        course={course}
        view={view}
        onRenamed={(renamed) =>
          setCourses((courses) => courses?.map((course) => (course.id === renamed.id ? renamed : course)))
        }
        onDeleted={() => {
          setCourses((courses) => courses?.filter((course) => course.id !== openId));
          window.location.hash = '';
        }}
      />
    );
  }

  return (
    <Page {...page}>
      <Title>Courses</Title>
      <NewCourse
        isFirst={courses.length === 0}
        onCreated={(course) => setCourses((courses) => [course, ...(courses ?? [])])}
      />
      {courses.length === 0 && <p>Each course keeps its own files and chats.</p>}
      <ul className="mt-2 grid gap-2">
        {courses.map((course) => (
          <li key={course.id}>
            <a
              href={`#/courses/${course.id}`}
              className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-md bg-heading/7 px-4 py-4 hover:bg-heading/12"
            >
              <span className="min-w-0 text-lg wrap-anywhere font-medium text-heading">{course.name}</span>
              <CourseDetails course={course} />
            </a>
          </li>
        ))}
      </ul>
    </Page>
  );
}

function NewCourse({
  isFirst,
  onCreated,
}: {
  isFirst: boolean;
  onCreated: (course: Course) => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');

    try {
      onCreated(await api<Course>('/api/courses', 'POST', { name }));
      setName('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-2" onSubmit={submit}>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-page p-2 focus-within:border-body">
        <input
          aria-label="Course name"
          placeholder="Add a course"
          className="min-w-0 flex-1 px-2 py-1.5 text-heading outline-none placeholder:text-body"
          maxLength={200}
          autoComplete="off"
          required
          autoFocus={isFirst}
          readOnly={busy}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          aria-label="Add course"
          title="Add course"
          disabled={busy || !name.trim()}
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-heading text-page hover:opacity-90 disabled:cursor-default disabled:bg-heading/10 disabled:text-body disabled:hover:opacity-100"
        >
          <Icon name="add" />
        </button>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </form>
  );
}

function CourseDetails({ course }: { course: Course }) {
  const details = [course.code, course.term].filter(Boolean).join(', ');
  return details && <span className="min-w-0 text-sm wrap-anywhere">{details}</span>;
}
