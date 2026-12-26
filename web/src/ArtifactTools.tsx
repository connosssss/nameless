import { useEffect } from 'react';
import { clearProblems, makeMap, useMaking } from './makeMap';
import { ErrorMessage, HeaderButton, Icon, IconButton } from './ui';

export function ArtifactTools({ courseId, onMade }: { courseId: string; onMade: () => Promise<void> }) {
  const { progress, problems, madeId } = useMaking(courseId);

  useEffect(() => {
    if (madeId) onMade().catch(() => {});
  }, [madeId, onMade]);

  return (
    <div className="grid shrink-0 gap-2 border-t border-line p-2">
      {problems.length > 0 && (
        <div className="flex max-h-40 items-start gap-1 overflow-y-auto pl-2">
          <div className="grid min-w-0 flex-1 gap-1 py-1 wrap-anywhere">
            {problems.map((problem) => <ErrorMessage key={problem}>{problem}</ErrorMessage>)}
          </div>
          <IconButton icon="close" size="small" label="Dismiss" onClick={() => clearProblems(courseId)} />
        </div>
      )}
      <p role="status" className="px-2 wrap-anywhere empty:hidden">{progress}</p>
      <div role="group" aria-label="Make artifacts" className="flex flex-wrap gap-1">
        <HeaderButton
          title="Map the main ideas in your files. New files take about 15 seconds each"
          disabled={progress !== ''}
          onClick={() => void makeMap(courseId)}
        >
          <span className="flex items-center gap-2">
            <Icon name="map" />
            {progress ? 'Making map…' : 'Make map'}
          </span>
        </HeaderButton>
      </div>
    </div>
  );
}
