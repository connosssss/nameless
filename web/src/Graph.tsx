import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
} from 'd3-force';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ConceptGraph } from './concepts';
import { fit, nextPoint, toGraph, zoom, type Point, type View } from './graphView';
import { Button } from './ui';

type Dot = Point & { id: string; radius: number; fx?: number | null; fy?: number | null };

const margin = { width: 45, height: 45 };
const dragStart = 5;

export function Graph({
  graph,
  selected,
  onSelect,
}: {
  graph: ConceptGraph;
  selected?: string;
  onSelect: (id?: string) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const dots = useRef<Dot[]>([]);
  const simulation = useRef<Simulation<Dot, undefined>>(undefined);
  const view = useRef<View>({ x: 0, y: 0, scale: 1 });
  const isFitted = useRef(true);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<{ dot?: Dot; start: Point; moved: boolean }>(undefined);
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [last, setLast] = useState<string>();

  const { concepts, links } = graph;
  const neighbors = findNeighbors(graph);
  const has = (id?: string) => concepts.some((concept) => concept.id === id);
  const active = [hovered, focused, selected].find(has);
  const tabStop = [last, selected].find(has) ?? concepts[0].id;

  function show(next: View) {
    view.current = next;
    const { x, y, scale } = next;
    layer.current?.setAttribute('transform', `translate(${x},${y}) scale(${scale})`);
    layer.current?.style.setProperty('--scale', String(scale));
  }

  function size() {
    return svg.current!.getBoundingClientRect();
  }

  function draw() {
    if (!layer.current) return;
    const at = new Map(dots.current.map((dot) => [dot.id, dot]));
    for (const element of layer.current.querySelectorAll<SVGGElement>('[data-dot]')) {
      const dot = at.get(element.dataset.dot!);
      if (dot) element.setAttribute('transform', `translate(${dot.x},${dot.y})`);
    }
    for (const line of layer.current.querySelectorAll('line')) {
      const [from, to] = [at.get(line.dataset.from!), at.get(line.dataset.to!)];
      if (!from || !to) continue;
      line.setAttribute('x1', String(from.x));
      line.setAttribute('y1', String(from.y));
      line.setAttribute('x2', String(to.x));
      line.setAttribute('y2', String(to.y));
    }
    if (isFitted.current) show(fit(dots.current, size(), margin));
  }

  function fitAll() {
    isFitted.current = true;
    draw();
  }

  function zoomBy(by: number, from?: Point) {
    const { width, height } = size();
    isFitted.current = false;
    show(zoom(view.current, by, from ?? { x: width / 2, y: height / 2 }));
  }

  function reveal(id?: string) {
    const dot = dots.current.find((dot) => dot.id === id);
    if (!dot || isFitted.current) return;
    const { width, height } = size();
    const { scale } = view.current;
    const [x, y] = [dot.x * scale + view.current.x, dot.y * scale + view.current.y];
    if (x > 20 && y > 20 && x < width - 20 && y < height - 40) return;
    show({ x: width / 2 - dot.x * scale, y: height / 2 - dot.y * scale, scale });
  }

  useEffect(() => {
    const old = new Map(dots.current.map((dot) => [dot.id, dot]));
    dots.current = [...findNeighbors(graph)].map(([id, { size }]) => {
      const { x, y } = old.get(id) ?? {};
      return { id, radius: dotRadius(size), x, y } as Dot;
    });
    const joined = graph.links.map(({ from, to }) => ({ source: from.id, target: to.id }));
    const { width, height } = size();
    const shape = Math.min(2, Math.max(0.6, height / width || 1));
    const moving = forceSimulation(dots.current)
      .force('links', forceLink<Dot, (typeof joined)[number]>(joined).id(({ id }) => id).distance(80))
      .force('apart', forceManyBody().strength(-260).distanceMax(500))
      .force('sideways', forceX(0).strength(0.07 * shape))
      .force('upright', forceY(0).strength(0.07 / shape))
      .force('collide', forceCollide<Dot>(({ radius }) => radius + 14))
      .on('tick', draw);
    if (old.size) moving.alpha(0.3);
    if (isStill()) moving.stop().tick(300);
    draw();
    simulation.current = moving;
    return () => void moving.stop();
  }, [graph]);

  useEffect(() => reveal(selected), [selected]);

  useEffect(() => {
    const resized = new ResizeObserver(() => {
      if (isFitted.current) draw();
      else reveal(selected);
    });
    resized.observe(svg.current!);
    return () => resized.disconnect();
  }, [selected]);

  useEffect(() => {
    const element = svg.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode ? 30 : 1) * (event.ctrlKey ? 5 : 1);
      zoomBy(Math.exp(-pixels / 600), place(event));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  function place(event: { clientX: number; clientY: number }): Point {
    const { left, top } = size();
    return { x: event.clientX - left, y: event.clientY - top };
  }

  function press(event: PointerEvent) {
    if (event.button) return;
    svg.current!.setPointerCapture(event.pointerId);
    const start = place(event);
    pointers.current.set(event.pointerId, start);
    const id = dotId(event.target);
    if (pointers.current.size > 1) letGo();
    drag.current = {
      dot: pointers.current.size > 1 ? undefined : dots.current.find((dot) => dot.id === id),
      start,
      moved: pointers.current.size > 1,
    };
  }

  function move(event: PointerEvent) {
    const before = pointers.current.get(event.pointerId);
    if (!before || !drag.current) return;
    const now = place(event);
    if (!drag.current.moved && distance(drag.current.start, now) < dragStart) return;
    drag.current.moved = true;
    isFitted.current = false;
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, now);

    const { dot } = drag.current;
    if (other) {
      const by = distance(now, other) / Math.max(1, distance(before, other));
      show(zoom(view.current, by, middle(before, other), middle(now, other)));
    } else if (dot) {
      const { x, y } = toGraph(view.current, now);
      Object.assign(dot, { x, y, fx: x, fy: y });
      setHovered(dot.id);
      if (isStill()) draw();
      else simulation.current?.alphaTarget(0.3).restart();
    } else {
      show(zoom(view.current, 1, before, now));
    }
  }

  function release(event: PointerEvent) {
    if (!pointers.current.delete(event.pointerId) || pointers.current.size) return;
    const { dot, moved } = drag.current!;
    letGo();
    drag.current = undefined;
    setHovered(undefined);
    if (!moved && event.type === 'pointerup') onSelect(dot?.id);
  }

  function letGo() {
    const dot = drag.current?.dot;
    if (dot) Object.assign(dot, { fx: null, fy: null });
    simulation.current?.alphaTarget(0);
  }

  function pressKey(event: KeyboardEvent, id: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(id);
      return;
    }
    const from = dots.current.find((dot) => dot.id === id)!;
    const next = nextPoint(dots.current, from, event.key);
    if (event.key.startsWith('Arrow')) event.preventDefault();
    if (!next) return;
    layer.current!.querySelector<SVGGElement>(`[data-dot="${CSS.escape(next.id)}"]`)!.focus();
    reveal(next.id);
  }

  return (
    <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
      <svg
        ref={svg}
        role="group"
        aria-label="Concept map. Use the arrow keys to move between concepts and Enter to open one"
        className="absolute inset-0 size-full cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <g ref={layer}>
          {links.map(({ from, to }) => {
            const isActive = active === from.id || active === to.id;
            return (
              <line
                key={JSON.stringify([from.id, to.id])}
                data-from={from.id}
                data-to={to.id}
                vectorEffect="non-scaling-stroke"
                className={`transition-[stroke,opacity] duration-200 ${isActive ? 'stroke-accent' : 'stroke-body'} ${
                  active ? (isActive ? 'opacity-90' : 'opacity-10') : 'opacity-35'
                }`}
              />
            );
          })}
          {concepts.map(({ id, name }) => {
            const isActive = active === id;
            const isNear = isActive || (active !== undefined && neighbors.get(active)!.has(id));
            const count = neighbors.get(id)!.size;
            const radius = dotRadius(count);
            return (
              <g
                key={id}
                data-dot={id}
                role="button"
                aria-label={`${name}, ${count} ${count === 1 ? 'connection' : 'connections'}`}
                aria-pressed={selected === id}
                tabIndex={tabStop === id ? 0 : -1}
                className={`group cursor-pointer outline-none transition-opacity duration-200 ${
                  active && !isNear ? 'opacity-15' : ''
                }`}
                onPointerEnter={() => setHovered(id)}
                onPointerLeave={() => setHovered(undefined)}
                onClick={(event) => event.detail === 0 && onSelect(id)}
                onFocus={(event) => {
                  setLast(id);
                  if (event.currentTarget.matches(':focus-visible')) setFocused(id);
                }}
                onBlur={() => setFocused(undefined)}
                onKeyDown={(event) => pressKey(event, id)}
              >
                <circle r={radius + 8} className="fill-transparent" />
                <circle
                  r={radius + 4}
                  vectorEffect="non-scaling-stroke"
                  className="fill-none stroke-accent stroke-2 opacity-0 group-focus-visible:opacity-100"
                />
                <circle
                  r={radius}
                  className={`transition-[fill] duration-200 ${isActive ? 'fill-accent' : 'fill-body'}`}
                />
                <text
                  y={radius}
                  dy="1.2em"
                  textAnchor="middle"
                  style={isNear ? undefined : { opacity: `calc(var(--scale) * 5 - ${hiddenUntil(count)})` }}
                  className={`stroke-page text-[length:calc(12px/var(--scale))] [paint-order:stroke] [stroke-linejoin:round] [stroke-width:0.25em] ${
                    isNear ? 'fill-heading' : 'fill-body'
                  }`}
                >
                  {name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="absolute right-3 bottom-3 grid w-11 gap-1">
        <ViewButton label="Zoom in" onClick={() => zoomBy(1.4)}>+</ViewButton>
        <ViewButton label="Zoom out" onClick={() => zoomBy(1 / 1.4)}>−</ViewButton>
        <ViewButton label="Fit the whole map" onClick={fitAll}>Fit</ViewButton>
      </div>
    </div>
  );
}

function ViewButton({ label, children, onClick }: { label: string; children: string; onClick: () => void }) {
  return (
    <div className="rounded-md bg-page">
      <Button variant="secondary" aria-label={label} title={label} onClick={onClick}>
        <span className="-mx-2">{children}</span>
      </Button>
    </div>
  );
}

function findNeighbors({ concepts, links }: ConceptGraph) {
  const neighbors = new Map(concepts.map(({ id }) => [id, new Set<string>()]));
  for (const { from, to } of links) {
    neighbors.get(from.id)!.add(to.id);
    neighbors.get(to.id)!.add(from.id);
  }
  return neighbors;
}

function dotRadius(connections: number) {
  return 4 + 2 * Math.sqrt(connections);
}

function hiddenUntil(connections: number) {
  return 2.9 - 0.8 * Math.sqrt(connections);
}

function isStill() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function dotId(target: EventTarget) {
  return (target as Element).closest<SVGGElement>('[data-dot]')?.dataset.dot;
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function middle(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
