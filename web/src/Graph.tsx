import { memo, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { ConceptGraph } from './concepts';
import { createScene, type Scene } from './graphScene';
import { GraphSettings } from './GraphSettings';
import { defaultSettings, type Settings } from './graphView';
import { Button } from './ui';

const settingsKey = 'graphSettings';

export function Graph({
  graph,
  selected,
  onSelect,
}: {
  graph: ConceptGraph;
  selected?: string;
  onSelect: (id?: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene>(undefined);
  const isPressing = useRef(false);
  const [settings, setSettings] = useState(loadSettings);
  const [last, setLast] = useState<string>();
  const pick = useEffectEvent(onSelect);

  const { concepts } = graph;
  const counts = useMemo(() => countNeighbors(graph), [graph]);
  const tabStop = [last, selected].find((id) => id !== undefined && counts.has(id)) ?? concepts[0].id;

  const buttons = useMemo(
    () =>
      concepts.map(({ id, name }) => (
        <ConceptButton
          key={id}
          id={id}
          name={name}
          count={counts.get(id)!.size}
          isSelected={selected === id}
          isTabStop={tabStop === id}
        />
      )),
    [concepts, counts, selected, tabStop],
  );

  function focusConcept(id: string) {
    list.current!.querySelector<HTMLElement>(`[data-dot="${CSS.escape(id)}"]`)?.focus();
  }

  function pressConcept(id: string) {
    isPressing.current = true;
    focusConcept(id);
    isPressing.current = false;
  }

  function changeSettings(next: Settings) {
    localStorage.setItem(settingsKey, JSON.stringify(next));
    setSettings(next);
  }

  useEffect(() => {
    const created = createScene(canvas.current!, { onPick: (id) => pick(id), onPress: pressConcept });
    scene.current = created;
    return () => created.stop();
  }, []);

  useEffect(() => scene.current!.update(graph, settings), [graph, settings]);
  useEffect(() => scene.current!.select(selected), [selected]);

  function moveFocus(id: string, key: string) {
    const next = scene.current!.next(id, key);
    if (next !== undefined) focusConcept(next);
  }

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
      <canvas
        ref={canvas}
        aria-hidden
        className="absolute inset-0 size-full cursor-grab touch-none select-none active:cursor-grabbing"
      />
      <div
        ref={list}
        role="group"
        aria-label="Concept map. Use the arrow keys to move between concepts and Enter to open one"
        onFocus={({ target }) => {
          const { dot } = target.dataset;
          setLast(dot);
          if (!isPressing.current && target.matches(':focus-visible')) scene.current!.focus(dot);
        }}
        onBlur={() => scene.current?.focus()}
        onKeyDown={(event) => {
          if (!event.key.startsWith('Arrow')) return;
          event.preventDefault();
          moveFocus((event.target as HTMLElement).dataset.dot!, event.key);
        }}
        onClick={({ target }) => onSelect((target as HTMLElement).dataset.dot)}
      >
        {buttons}
      </div>
      <div className="absolute right-3 bottom-3 grid w-11 gap-1">
        <ViewButton label="Zoom in" onClick={() => scene.current!.zoomBy(1.4)}>+</ViewButton>
        <ViewButton label="Zoom out" onClick={() => scene.current!.zoomBy(1 / 1.4)}>−</ViewButton>
        <ViewButton label="Fit the whole map" onClick={() => scene.current!.fitAll()}>Fit</ViewButton>
      </div>
      <GraphSettings settings={settings} onChange={changeSettings} />
    </div>
  );
}

const ConceptButton = memo(function ConceptButton({
  id,
  name,
  count,
  isSelected,
  isTabStop,
}: {
  id: string;
  name: string;
  count: number;
  isSelected: boolean;
  isTabStop: boolean;
}) {
  return (
    <button
      type="button"
      data-dot={id}
      aria-label={`${name}, ${count} ${count === 1 ? 'connection' : 'connections'}`}
      aria-pressed={isSelected}
      tabIndex={isTabStop ? 0 : -1}
      className="sr-only top-0 left-0"
    />
  );
});

function ViewButton({ label, children, onClick }: { label: string; children: string; onClick: () => void }) {
  return (
    <div className="rounded-md bg-page">
      <Button variant="secondary" aria-label={label} title={label} onClick={onClick}>
        <span className="-mx-2">{children}</span>
      </Button>
    </div>
  );
}

function loadSettings(): Settings {
  return { ...defaultSettings, ...JSON.parse(localStorage.getItem(settingsKey) ?? '{}') };
}

function countNeighbors({ concepts, links }: ConceptGraph) {
  const neighbors = new Map(concepts.map(({ id }) => [id, new Set<string>()]));
  for (const { from, to } of links) {
    neighbors.get(from.id)!.add(to.id);
    neighbors.get(to.id)!.add(from.id);
  }
  return neighbors;
}
