import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from './api';
import { Conversations } from './Conversations';
import { Sources } from './Sources';
import { Button, Card, ErrorMessage, Field, TextLink, Title } from './ui';

type Course = { id: string; name: string; code: string | null; term: string | null };

export function Courses({ openId }: { openId?: string }) {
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

  if (error) return <Card><ErrorMessage>{error}</ErrorMessage></Card>;
  if (!courses) return <Card>Loading…</Card>;

  if (openId) {
    
    return (
      <CoursePage
        key={openId}
        course={courses.find((course) => course.id === openId)}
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
    <Card>
      {courses.length > 0 && (
        <>
          <Title>Courses</Title>
          <ul className="grid gap-2">
            
            {courses.map((course) => (
              <li key={course.id}>
                <a
                  href={`#/courses/${course.id}`}
                  className="block rounded-md border border-line px-3 py-2.5 hover:border-body"
                >
                  <span className="block wrap-anywhere text-heading">{course.name}</span>
                  <CourseDetails course={course} />
                </a>
              </li>
            ))}
            
          </ul>
        </>
      )}
      <Title>Add Courses</Title>
      <NewCourse onCreated={(course) => setCourses((courses) => [course, ...(courses ?? [])])} />
      <TextLink href="#/account">Account</TextLink>
    </Card>
  );
}

function NewCourse({ onCreated }: { onCreated: (course: Course) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError('');

    try {
      onCreated(await api<Course>('/api/courses', 'POST', Object.fromEntries(new FormData(form))));
      form.reset();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <Field label="Course name" name="name" maxLength={200} required />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" disabled={busy}>Add course</Button>
    </form>
  );
}

function CoursePage({
  course,
  onRenamed,
  onDeleted,
}: {
  course?: Course;
  onRenamed: (course: Course) => void;
  onDeleted: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function rename(course: Course) {
    const name = window.prompt('New name', course.name);
    if (name === null) return;
    setBusy(true);
    setError('');

    try {
      onRenamed(await api<Course>(`/api/courses/${course.id}`, 'PATCH', { name }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(course: Course) {
    if (!window.confirm(`Delete ${course.name} with all of its files and questions? This can't be undone.`)) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/courses/${course.id}`, 'DELETE');
      onDeleted();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Card>
      <TextLink href="#">All courses</TextLink>
      {course ? (
        <>
          <Title onDoubleClick={() => rename(course)}>{course.name}</Title>
          <CourseDetails course={course} />
          <Button variant="secondary" onClick={() => (window.location.hash = `#/courses/${course.id}/map`)}>
            Concept map
          </Button>
          <Conversations courseId={course.id} />
          <Sources courseId={course.id} />
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <div className="flex gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => rename(course)}>
              Rename course
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => remove(course)}>
              Delete course
            </Button>
          </div>
        </>
      ) : (
        <p>Course not found.</p>
      )}
    </Card>
  );
}

function CourseDetails({ course }: { course: Course }) {
  const details = [course.code, course.term].filter(Boolean).join(' · ');
  return details && <span className="block wrap-anywhere">{details}</span>;
}
