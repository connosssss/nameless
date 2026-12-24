import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from './api';
import { CoursePage, type Course, type CourseView } from './CoursePage';
import { Button, Card, ErrorMessage, Field, TextLink, Title } from './ui';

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

  if (error) return <Card><ErrorMessage>{error}</ErrorMessage></Card>;
  if (!courses) return <Card>Loading…</Card>;

  if (openId) {
    const course = courses.find((course) => course.id === openId);
    if (!course) {
      return (
        <Card>
          <TextLink href="#">All courses</TextLink>
          <p>Course not found.</p>
        </Card>
      );
    }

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

function CourseDetails({ course }: { course: Course }) {
  const details = [course.code, course.term].filter(Boolean).join(' · ');
  return details && <span className="block wrap-anywhere">{details}</span>;
}
