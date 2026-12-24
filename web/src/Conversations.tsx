import { useState } from 'react';
import { api, errorText } from './api';
import { ErrorMessage, IconButton, PaneHeader } from './ui';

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
    <>
      <PaneHeader title="Chats">
        <IconButton
          icon="add"
          label="New chat"
          onClick={() => (window.location.hash = `#/courses/${courseId}/ask/${crypto.randomUUID()}`)}
        />
      </PaneHeader>
      {(error || loadError) && (
        <div className="px-2 py-1">
          <ErrorMessage>{error || loadError}</ErrorMessage>
        </div>
      )}
      {!conversations && !loadError && <p className="px-2 py-1">Loading chats…</p>}
      {conversations?.length === 0 && <p className="px-2 py-1">Your questions will be listed here.</p>}
      <ul>
        {conversations?.map((conversation) => {
          const isOpen = conversation.id === openId;
          return (
            <li
              key={conversation.id}
              className={`group flex items-center rounded-md ${isOpen ? 'bg-heading/8' : 'hover:bg-heading/5'}`}
            >
              <a
                href={`#/courses/${courseId}/ask/${conversation.id}`}
                title={conversation.question}
                aria-current={isOpen ? 'page' : undefined}
                className={`min-w-0 flex-1 truncate rounded-md px-2 py-1.5 hover:text-heading ${isOpen ? 'text-heading' : ''}`}
              >
                {conversation.question}
              </a>
              <div className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                <IconButton
                  icon="delete"
                  size="small"
                  label={`Delete ${conversation.question}`}
                  disabled={busy}
                  onClick={() => remove(conversation)}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
