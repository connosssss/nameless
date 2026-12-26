import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { errorText } from './api';
import {
  buildGraph,
  connections,
  filesToRead,
  needsLinks,
  type ConceptGraph,
  type CourseMap as Map,
  type GraphConcept,
  type MapFile,
  type Place,
} from './concepts';
import { placeLabel } from './files';
import { Graph } from './Graph';
import { loadMap, makeMap } from './makeMap';
import { Button, ErrorMessage, HeaderButton, Page } from './ui';

export default function CourseMap({ courseId }: { courseId: string }) {
  const [map, setMap] = useState<Map>();
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [progress, setProgress] = useState('');
  const [exporting, setExporting] = useState(false);
  const [isList, setIsList] = useState(false);
  const [selected, setSelected] = useState<string>();
  const left = useRef<AbortController>(undefined);

  useEffect(() => {
    const stop = new AbortController();
    left.current = stop;
    loadMap(courseId).then(
      (map) => !stop.signal.aborted && setMap(map),
      (e) => !stop.signal.aborted && setError(errorText(e)),
    );
    return () => stop.abort();
  }, [courseId]);

  const graph = useMemo(() => map && buildGraph(map), [map]);
  const back = { label: 'Back to the course', href: `#/courses/${courseId}` };

  if (!map || !graph) {
    return (
      <Page wide back={back}>
        <div className="p-6">
          {error ? (
            <ErrorMessage>{error === 'Not found' ? 'Course not found.' : error}</ErrorMessage>
          ) : (
            <p>Loading…</p>
          )}
        </div>
      </Page>
    );
  }

  async function update(map: Map) {
    const { signal } = left.current!;
    setProblems([]);
    setProgress('Starting…');
    try {
      const problems = await makeMap(courseId, map, signal, setMap, setProgress);
      setProblems(problems);
    } catch (e) {
      if (signal.aborted) return;
      setProblems([errorText(e)]);
    }
    setProgress('');
  }

  async function exportVault(map: Map) {
    setProblems([]);
    setExporting(true);
    try {
      const { downloadVault } = await import('./exportVault');
      await downloadVault(map);
    } catch (e) {
      setProblems([`The export didn't work. ${errorText(e)}`]);
    } finally {
      setExporting(false);
    }
  }

  function close(event: KeyboardEvent) {
    if (event.key !== 'Escape' || isList || !selected) return;
    setSelected(undefined);
    focusDot();
  }

  const isMade = map.files.some(({ concepts }) => concepts);
  const isOutdated = filesToRead(map).length > 0 || needsLinks(map);
  const hasReady = map.files.some(({ ready }) => ready);
  const unfinished = map.files.filter(({ ready }) => !ready).map(({ title }) => title);
  const cut = map.files.filter(({ cut, concepts }) => cut && concepts).map(({ title }) => title);
  const concept = graph.concepts.find(({ id }) => id === selected);
  const details = { graph, courseId, onOpen: setSelected };

  const actions = (
    <>
      {graph.concepts.length > 0 && (
        <div className="flex gap-1" role="group" aria-label="View">
          {['Graph', 'List'].map((name) => (
            <HeaderButton
              key={name}
              aria-pressed={isList === (name === 'List')}
              onClick={() => setIsList(name === 'List')}
            >
              {name}
            </HeaderButton>
          ))}
        </div>
      )}
      {hasReady && (
        <HeaderButton disabled={exporting} onClick={() => exportVault(map)}>
          {exporting ? 'Exporting…' : 'Export to Obsidian'}
        </HeaderButton>
      )}
    </>
  );

  const notices = (
    <div className="grid px-4 text-sm wrap-anywhere *:pb-1.5">
      {isOutdated && isMade && !progress && (
        <p>
          This map is out of date.{' '}
          <button
            type="button"
            className="cursor-pointer text-heading underline"
            onClick={() => update(map)}
          >
            Update the map
          </button>
        </p>
      )}
      {unfinished.length > 0 && (
        <p>
          Not finished reading, so not updated here: {unfinished.join(', ')}. Open them on the
          course page to finish.
        </p>
      )}
      {cut.length > 0 && (
        <p>Too long to map in full, so only the first part is here: {cut.join(', ')}.</p>
      )}
      {problems.map((problem) => <ErrorMessage key={problem}>{problem}</ErrorMessage>)}
      <p role="status" className="empty:hidden">{progress}</p>
    </div>
  );

  return (
    <div onKeyDown={close}>
      <Page wide back={back} title={map.course} actions={actions} notices={notices}>
        {graph.concepts.length === 0 && (
          <div className="m-auto grid max-w-sm gap-4 p-4 text-center">
            <p>{emptyText(isMade, isOutdated, hasReady)}</p>
            {isOutdated && !isMade && (
              <Button disabled={progress !== ''} onClick={() => update(map)}>Make the map</Button>
            )}
          </div>
        )}
        {graph.concepts.length > 0 && isList && <List {...details} selected={selected} />}
        {graph.concepts.length > 0 && !isList && (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <Graph graph={graph} selected={selected} onSelect={setSelected} />
            {concept && (
              <aside
                aria-label="Concept details"
                className="max-h-1/2 overflow-y-auto border-t border-line p-4 md:max-h-none md:w-96 md:border-t-0 md:border-l"
              >
                <div className="float-right ml-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSelected(undefined);
                      focusDot();
                    }}
                  >
                    Close
                  </Button>
                </div>
                <Details key={concept.id} {...details} concept={concept} isOpen />
              </aside>
            )}
          </div>
        )}
      </Page>
    </div>
  );
}

type DetailsProps = { graph: ConceptGraph; courseId: string; onOpen: (id: string) => void };

function List({ selected, ...details }: DetailsProps & { selected?: string }) {
  const concepts = details.graph.concepts.toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ul className="mx-auto grid max-w-2xl px-4 pb-8">
        {concepts.map((concept) => (
          <li key={concept.id} className="border-b border-line py-5">
            <Details {...details} concept={concept} isOpen={concept.id === selected} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Details({
  graph,
  courseId,
  onOpen,
  concept,
  isOpen,
}: DetailsProps & { concept: GraphConcept; isOpen: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView();
  }, [isOpen]);

  return (
    <article className="grid gap-3 wrap-anywhere">
      <h2
        ref={heading}
        tabIndex={-1}
        className="scroll-mt-4 text-xl font-medium text-heading outline-none focus-visible:text-accent"
      >
        {concept.name}
      </h2>
      {concept.parts.map(({ file, explanation, places }) => (
        <div key={file.id} className="grid gap-1">
          <p className="text-heading">{explanation}</p>
          <p className="text-sm">{file.title}</p>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {placeLinks(file, places).map(({ page, ord, label }) => (
              <li key={label}>
                <a
                  href={`#/courses/${courseId}/files/${file.id}/${page}/${ord}`}
                  className="underline hover:text-heading"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Connections graph={graph} concept={concept} onOpen={onOpen} />
    </article>
  );
}

function Connections({
  graph,
  concept,
  onOpen,
}: Omit<DetailsProps, 'courseId'> & { concept: GraphConcept }) {
  const links = connections(graph, concept);
  if (!links.length) return <p className="text-sm">No connections.</p>;
  const name = (end: GraphConcept) =>
    end === concept ? (
      end.name
    ) : (
      <button
        type="button"
        className="cursor-pointer text-left text-heading underline"
        onClick={() => onOpen(end.id)}
      >
        {end.name}
      </button>
    );

  return (
    <>
      <h3 className="text-sm font-medium text-heading">Connections</h3>
      <ul className="grid gap-1.5">
        {links.map(({ from, to, how }) => (
          <li key={JSON.stringify([from.id, to.id])}>
            {name(from)} {how} {name(to)}
          </li>
        ))}
      </ul>
    </>
  );
}

function placeLinks({ mime, title }: MapFile, places: Place[]) {
  const links = places.map((place, index) => ({
    ...place,
    label: placeLabel(mime, place.page) || (places.length > 1 ? `${title}, part ${index + 1}` : title),
  }));
  return links.filter(({ label }, index) => links.findIndex((link) => link.label === label) === index);
}

function emptyText(isMade: boolean, isOutdated: boolean, hasReady: boolean) {
  if (!hasReady) return 'There are no files to map yet. Add one on the course page first.';
  if (isMade) return 'No concepts were found in these files.';
  if (!isOutdated) return 'These files have no text to map.';
  return 'See the main ideas in your files and how they connect. This takes about 15 seconds per file.';
}

function focusDot() {
  document.querySelector<HTMLElement>('[data-dot][tabindex="0"]')?.focus();
}
