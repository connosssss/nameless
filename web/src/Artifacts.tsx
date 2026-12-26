import { useState } from 'react';
import { api, errorText } from './api';
import { ErrorMessage, PaneHeader, PaneItem } from './ui';

export type Artifact = { id: string; kind: 'map' | 'note'; title: string; createdAt: string };

export function Artifacts({
  courseId,
  artifacts,
  loadError,
  onChanged,
}: {
  courseId: string;
  artifacts?: Artifact[];
  loadError: string;
  onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove({ id, title }: Artifact) {
    if (!window.confirm(`Delete "${title}"? This can't be undone.`)) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/courses/${courseId}/artifacts/${id}`, 'DELETE');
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
          <p className="px-2 py-1">Things you make from this course will be listed here.</p>
        )}
        <ul>
          {artifacts?.map((artifact) => (
            <PaneItem
              key={artifact.id}
              title={artifact.title}
              busy={busy}
              onDelete={() => remove(artifact)}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}
