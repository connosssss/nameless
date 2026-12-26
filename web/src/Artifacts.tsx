import { useEffect, useState } from 'react';
import { api, errorText } from './api';
import { shortTime } from './dates';
import { finishMap, useMaking } from './makeMap';
import { ErrorMessage, Icon, PaneHeader, PaneItem } from './ui';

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
  const { progress, madeId } = useMaking(courseId);
  const isMaking = progress !== '' && !artifacts?.some(({ id }) => id === madeId);

  useEffect(() => {
    if (!madeId) return;
    onChanged()
      .then(() => setError(''), (e) => setError(errorText(e)))
      .finally(() => finishMap(courseId, madeId));
  }, [courseId, madeId, onChanged]);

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
        {artifacts?.length === 0 && !isMaking && (
          <p className="px-2 py-1">Maps you make and answers you save will be listed here.</p>
        )}
        <ul>
          {isMaking && <MapInProgress progress={progress} />}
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

function MapInProgress({ progress }: { progress: string }) {
  return (
    <li ref={scrollToRow} aria-busy className="flex gap-2 px-2 py-1.5">
      <span className="shrink-0"><Icon name="loading" /></span>
      <div className="min-w-0 wrap-anywhere">
        <p>Concept map</p>
        <p role="status" className="text-xs">{progress}</p>
      </div>
    </li>
  );
}

function scrollToRow(row: HTMLLIElement | null) {
  row?.scrollIntoView({ block: 'nearest' });
}

function fullTitle({ kind, title, createdAt }: Artifact) {
  return kind === 'map' ? `${title}, ${shortTime(createdAt)}` : title;
}
