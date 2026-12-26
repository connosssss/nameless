import { useState } from 'react';
import { api, errorText } from './api';
import { shortTime } from './dates';
import { ErrorMessage, PaneHeader, PaneItem } from './ui';

export type Artifact = { id: string; kind: 'map' | 'note'; title: string; createdAt: string };

export function Artifacts({
  courseId,
  artifacts,
  loadError,
  openId,
  onChanged,
  onDeleted,
}: {
  courseId: string;
  artifacts?: Artifact[];
  loadError: string;
  openId?: string;
  onChanged: () => Promise<void>;
  onDeleted: (id: string) => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove(artifact: Artifact) {
    if (!window.confirm(`Delete "${fullTitle(artifact)}"? This can't be undone.`)) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/courses/${courseId}/artifacts/${artifact.id}`, 'DELETE');
      onDeleted(artifact.id);
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Artifacts" className="flex min-h-0 flex-col">
      <PaneHeader title="Artifacts" />
      <div className="min-h-0 overflow-y-auto">
        {(error || loadError) && (
          <div className="px-2 py-1">
            <ErrorMessage>{error || loadError}</ErrorMessage>
          </div>
        )}
        {!artifacts && !loadError && <p className="px-2 py-1">Loading artifacts…</p>}
        {artifacts?.length === 0 && (
          <p className="px-2 py-1">Maps you make and answers you save will be listed here.</p>
        )}
        <ul>
          {artifacts?.map((artifact) => (
            <PaneItem
              key={artifact.id}
              title={fullTitle(artifact)}
              icon={artifact.kind}
              href={`#/courses/${courseId}/${artifact.kind}s/${artifact.id}`}
              isOpen={artifact.id === openId}
              busy={busy}
              onDelete={() => remove(artifact)}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}

function fullTitle({ kind, title, createdAt }: Artifact) {
  return kind === 'map' ? `${title}, ${shortTime(createdAt)}` : title;
}
