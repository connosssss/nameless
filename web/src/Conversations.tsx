import { useEffect, useState } from 'react';
import { api, errorText } from './api';
import { Button, ErrorMessage, Title } from './ui';

type Conversation = { id: string; question: string };

export function Conversations({ courseId }: { courseId: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

  async function remove({ id, question }: Conversation) {
    setBusy(true);
    setError('');

    try {
      await api(`/api/courses/${courseId}/conversations/${id}`, 'DELETE');
      setConversations((conversations) => conversations.filter((conversation) => conversation.id !== id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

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
        <ul className="grid min-w-0 gap-2">
          {conversations.map((conversation) => (
            <li key={conversation.id} className="flex min-w-0 gap-2">
              <a
                href={`#/courses/${courseId}/ask/${conversation.id}`}
                className="min-w-0 flex-1 truncate rounded-md border border-line px-3 py-2.5 text-heading hover:border-body"
              >
                {conversation.question}
              </a>
              <div>
                <Button
                  variant="secondary"
                  aria-label={`Delete ${conversation.question}`}
                  disabled={busy}
                  onClick={() => remove(conversation)}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
