import { useEffect, useState } from 'react';
import type { Message } from './answers';
import { api, errorText } from './api';
import { shortTime } from './dates';
import { Exchange } from './Exchange';
import { ErrorMessage } from './ui';

type SavedNote = { createdAt: string; content: Message };

export default function Note({ courseId, noteId }: { courseId: string; noteId: string }) {
  const [note, setNote] = useState<SavedNote>();
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    api<SavedNote>(`/api/courses/${courseId}/artifacts/${noteId}`).then(
      (note) => !ignore && setNote(note),
      (e) => !ignore && setError(errorText(e)),
    );

    return () => {
      ignore = true;
    };
  }, [courseId, noteId]);

  if (error) return <ErrorMessage>{error === 'Not found' ? 'Note not found.' : error}</ErrorMessage>;
  if (!note) return <p>Loading…</p>;
  return (
    <>
      <p className="text-sm">Saved {shortTime(note.createdAt)}</p>
      <Exchange courseId={courseId} message={note.content} />
    </>
  );
}
