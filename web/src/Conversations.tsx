import { useEffect, useState } from 'react';
import { api, errorText } from './api';
import { Button, ErrorMessage, Title } from './ui';

type Conversation = { id: string; question: string };

export function Conversations({ courseId }: { courseId: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    api<Conversation[]>(`/api/courses/${courseId}/conversations`).then(
      (conversations) => !ignore && setConversations(conversations),
      (e) => !ignore && setError(errorText(e)),
    );

    return () => {
      ignore = true;
    };
  }, [courseId]);

  return (
    <>
      <Title>Ask</Title>
      <Button
        onClick={() => (window.location.hash = `#/courses/${courseId}/ask/${crypto.randomUUID()}`)}
      >
        Ask a question
      </Button>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {conversations.length > 0 && (
        <ul className="grid gap-2">
          {conversations.map(({ id, question }) => (
            <li key={id}>
              <a
                href={`#/courses/${courseId}/ask/${id}`}
                className="block truncate rounded-md border border-line px-3 py-2.5 text-heading hover:border-body"
              >
                {question}
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
