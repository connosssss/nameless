import { useState } from 'react';
import { api, errorText } from './api';
import { ErrorMessage, IconButton, PaneHeader, PaneItem } from './ui';

export type Conversation = { id: string; question: string };

export function Conversations({
  courseId,
  conversations,
  loadError,
  openId,
  onChanged,
  onDeleted,
}: {
  courseId: string;
  conversations?: Conversation[];
  loadError: string;
  openId?: string;
  onChanged: () => Promise<void>;
  onDeleted: (id: string) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove({ id, question }: Conversation) {
    if (!window.confirm(`Delete the chat "${question}"? This can't be undone.`)) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/courses/${courseId}/conversations/${id}`, 'DELETE');
      onDeleted(id);
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Chats" className="flex min-h-0 flex-col">
      <PaneHeader title="Chats">
        <IconButton
          icon="add"
          label="New chat"
          onClick={() => (window.location.hash = `#/courses/${courseId}/ask/${crypto.randomUUID()}`)}
        />
      </PaneHeader>
      <div className="min-h-0 overflow-y-auto">
        {(error || loadError) && (
          <div className="px-2 py-1">
            <ErrorMessage>{error || loadError}</ErrorMessage>
          </div>
        )}
        {!conversations && !loadError && <p className="px-2 py-1">Loading chats…</p>}
        {conversations?.length === 0 && <p className="px-2 py-1">Your questions will be listed here.</p>}
        <ul>
          {conversations?.map((conversation) => (
            <PaneItem
              key={conversation.id}
              title={conversation.question}
              href={`#/courses/${courseId}/ask/${conversation.id}`}
              isOpen={conversation.id === openId}
              busy={busy}
              onDelete={() => remove(conversation)}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}
