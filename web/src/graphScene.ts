import type { ConceptGraph } from './concepts';
import { createSimulation, startPoint, type Body, type Simulation } from './forces';
import {
  defaultSettings,
  dotRadius,
  fit,
  labelHeight,
  nextPoint,
  roomyLabels,
  toGraph,
  zoom,
  type Point,
  type Settings,
  type View,
} from './graphView';
import { drawSheet, measureLabels, spriteHeight, writeLabel, type LabelSheet } from './labelSheet';

type Dot = Body & {
  id: string;
  name: string;
  index: number;
  labelWidth: number;
  labelOpacity: number;
  near: Set<Dot>;
};

export type Scene = ReturnType<typeof createScene>;

const margin = { width: 45, height: 45 };
const dragStart = 5;
const fadeTime = 200;
const ticksPerSecond = 180;
const frameBudget = 8;
const openBudget = 100;
const forceKeys = ['dotSize', 'center', 'repel', 'link', 'distance'] as const;

export function createScene(
  canvas: HTMLCanvasElement,
  { onPick, onPress }: { onPick: (id?: string) => void; onPress: (id: string) => void },
) {
  const context = canvas.getContext('2d')!;
  const stopping = new AbortController();
  const { signal } = stopping;
  const pointers = new Map<number, Point>();
  const stillness = window.matchMedia('(prefers-reduced-motion: reduce)');
  let colors = readColors();
  let size = canvas.getBoundingClientRect();
  let graph: ConceptGraph | undefined;
  let settings: Settings = defaultSettings;
  let dots: Dot[] = [];
  let byId = new Map<string, Dot>();
  let lines: [Dot, Dot][] = [];
  let simulation: Simulation | undefined;
  let sheet: LabelSheet | undefined;
  let view: View = { x: 0, y: 0, scale: 1 };
  let isFitted = true;
  let roomy: Set<string> | undefined;
  let roomyScale = 0;
  let drag: { dot?: Dot; start: Point; moved: boolean } | undefined;
  let hovered: string | undefined;
  let focused: string | undefined;
  let selected: string | undefined;
  let lit: Dot | undefined;
  let dimming = 0;
  let frame = 0;
  let lastFrame = 0;

  function request() {
    frame ||= requestAnimationFrame(step);
  }

  function step(now: number) {
    frame = 0;
    const passed = lastFrame ? Math.min(50, now - lastFrame) : 1000 / 60;
    lastFrame = now;
    if (simulation?.isMoving() && !stillness.matches) {
      simulation.step(Math.max(1, Math.round((passed * ticksPerSecond) / 1000)), frameBudget);
      roomy = undefined;
    }
    const isFading = draw(stillness.matches ? Infinity : passed);
    if (isFading || (simulation?.isMoving() && !stillness.matches)) request();
    else lastFrame = 0;
  }

  function draw(passed: number) {
    if (!dots.length || !size.width || !size.height) return false;
    const ratio = window.devicePixelRatio;
    if (sheet?.ratio !== ratio) {
      const ink = { font: colors.font, text: colors.body, page: colors.page };
      sheet = drawSheet(dots.map(({ name }) => name), dots.map(({ labelWidth }) => labelWidth), ink, ratio);
      resizeCanvas(ratio);
    }
    if (isFitted) view = fit(dots, size, margin);
    const { x, y, scale } = view;
    if (!roomy || roomyScale !== scale) {
      roomy = roomyLabels(dots, scale, settings.textFade);
      roomyScale = scale;
    }

    const active = findActive();
    if (active) lit = active;
    dimming = approach(dimming, active ? 1 : 0, passed);
    if (!dimming) lit = undefined;
    let isFading = dimming !== (active ? 1 : 0);
    const isNear = (dot: Dot) => dot === lit || lit!.near.has(dot);

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, size.width, size.height);
    context.lineWidth = settings.lineWidth;
    const drawLines = (wanted: boolean, color: string, opacity: number) => {
      context.beginPath();
      for (const [from, to] of lines) {
        if ((from === lit || to === lit) !== wanted) continue;
        context.moveTo(from.x * scale + x, from.y * scale + y);
        context.lineTo(to.x * scale + x, to.y * scale + y);
      }
      context.globalAlpha = opacity;
      context.strokeStyle = color;
      context.stroke();
    };
    drawLines(false, colors.body, 0.35 - 0.25 * dimming);
    if (lit) drawLines(true, colors.accent, 0.35 + 0.55 * dimming);

    const isInView = (dot: Dot) => {
      const reach = Math.max(dot.radius * scale + labelHeight, dot.labelWidth / 2);
      const [left, top] = [dot.x * scale + x, dot.y * scale + y];
      return left > -reach && top > -reach && left < size.width + reach && top < size.height + reach;
    };
    const drawDots = (chosen: Dot[], color: string, opacity: number) => {
      context.beginPath();
      for (const dot of chosen) {
        const [left, top, radius] = [dot.x * scale + x, dot.y * scale + y, dot.radius * scale];
        context.moveTo(left + radius, top);
        context.arc(left, top, radius, 0, 2 * Math.PI);
      }
      context.globalAlpha = opacity;
      context.fillStyle = color;
      context.fill();
    };
    const seen = dots.filter(isInView);
    const near = lit ? seen.filter(isNear) : [];
    drawDots(lit ? seen.filter((dot) => !isNear(dot)) : seen, colors.body, 1 - 0.85 * dimming);
    drawDots(near, colors.body, 1);
    if (lit) drawDots([lit], colors.accent, dimming);

    for (const dot of dots) {
      const target = roomy.has(dot.id) ? 1 : 0;
      dot.labelOpacity = approach(dot.labelOpacity, target, passed);
      isFading ||= dot.labelOpacity !== target;
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    const height = Math.round(spriteHeight * ratio);
    for (const dot of seen) {
      const opacity = dot.labelOpacity * (lit && !isNear(dot) ? 1 - 0.85 * dimming : 1);
      if (!opacity) continue;
      const { left, top, width } = sheet!.places[dot.index];
      const wide = Math.round(width * ratio);
      context.globalAlpha = opacity;
      context.drawImage(
        sheet!.image,
        Math.round(left * ratio),
        Math.round(top * ratio),
        wide,
        height,
        Math.round((dot.x * scale + x) * ratio - wide / 2),
        Math.round(((dot.y + dot.radius) * scale + y) * ratio),
        wide,
        height,
      );
    }

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalAlpha = dimming;
    const ink = { font: colors.font, text: colors.heading, page: colors.page };
    for (const dot of near) {
      const [middle, top] = [dot.x * scale + x, (dot.y + dot.radius) * scale + y];
      writeLabel(context, dot.name, Math.round(middle), Math.round(top), ink);
    }
    const ringed = focused === undefined ? undefined : byId.get(focused);
    if (ringed) {
      context.beginPath();
      context.arc(ringed.x * scale + x, ringed.y * scale + y, (ringed.radius + 4) * scale, 0, 2 * Math.PI);
      context.globalAlpha = 1;
      context.lineWidth = 2;
      context.strokeStyle = colors.accent;
      context.stroke();
    }
    return isFading;
  }

  function findActive() {
    for (const id of [hovered, focused, selected]) {
      const dot = id === undefined ? undefined : byId.get(id);
      if (dot) return dot;
    }
    return undefined;
  }

  function readColors() {
    const style = getComputedStyle(canvas);
    const color = (name: string) => style.getPropertyValue(`--${name}`).trim();
    return {
      body: color('body'),
      heading: color('heading'),
      accent: color('accent'),
      page: color('page'),
      font: `12px ${style.fontFamily}`,
    };
  }

  function resizeCanvas(ratio: number) {
    const [width, height] = [Math.round(size.width * ratio), Math.round(size.height * ratio)];
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }

  function update(nextGraph: ConceptGraph, next: Settings) {
    const isNew = nextGraph !== graph;
    const isFirst = !dots.length;
    const isForced = isNew || forceKeys.some((key) => next[key] !== settings[key]);
    settings = next;
    roomy = undefined;
    if (isNew) load(nextGraph);
    if (isForced) {
      for (const dot of dots) dot.radius = dot.weight * settings.dotSize;
      const shape = Math.min(2, Math.max(0.6, size.height / size.width || 1));
      simulation!.configure(settings, shape);
      simulation!.warm(0.5);
      if (stillness.matches) simulation!.run(Infinity);
      else if (isFirst) simulation!.run(openBudget);
    }
    if (isFirst) draw(Infinity);
    request();
  }

  function load(next: ConceptGraph) {
    graph = next;
    const old = byId;
    const widths = measureLabels(next.concepts.map(({ name }) => name), colors.font);
    dots = next.concepts.map(({ id, name }, index) => {
      const { x, y, labelOpacity } = old.get(id) ?? { ...startPoint(index), labelOpacity: 0 };
      return { id, name, index, x, y, labelOpacity, labelWidth: widths[index], weight: 0, radius: 0, near: new Set() };
    });
    byId = new Map(dots.map((dot) => [dot.id, dot]));
    lines = next.links.map(({ from, to }) => [byId.get(from.id)!, byId.get(to.id)!]);
    for (const [from, to] of lines) {
      from.near.add(to);
      to.near.add(from);
    }
    for (const dot of dots) dot.weight = dotRadius(dot.near.size);
    simulation = createSimulation(dots, lines.map(([from, to]) => [from.index, to.index]));
    sheet = undefined;
    lit = undefined;
    if (drag) drag.dot = undefined;
  }

  function reveal(id?: string) {
    const dot = id === undefined ? undefined : byId.get(id);
    if (!dot || isFitted) return;
    const { width, height } = size;
    const { scale } = view;
    const [x, y] = [dot.x * scale + view.x, dot.y * scale + view.y];
    if (x > 20 && y > 20 && x < width - 20 && y < height - 40) return;
    view = { x: width / 2 - dot.x * scale, y: height / 2 - dot.y * scale, scale };
    request();
  }

  function zoomBy(by: number, from: Point = { x: size.width / 2, y: size.height / 2 }) {
    isFitted = false;
    view = zoom(view, by, from);
    request();
  }

  function dotAt({ x, y }: Point) {
    const { scale } = view;
    let found: Dot | undefined;
    let nearest = Infinity;
    for (const dot of dots) {
      const [across, down] = [x - dot.x * scale - view.x, y - dot.y * scale - view.y];
      const away = Math.hypot(across, down) - dot.radius * scale;
      if (away < Math.max(4, 8 * scale) && away < nearest) [found, nearest] = [dot, away];
    }
    return found ?? dots.find((dot) => {
      const [across, down] = [x - dot.x * scale - view.x, y - (dot.y + dot.radius) * scale - view.y];
      return dot.labelOpacity > 0.5 && Math.abs(across) < dot.labelWidth / 2 && down > 0 && down < labelHeight;
    });
  }

  function hover(id?: string) {
    if (hovered === id) return;
    hovered = id;
    canvas.style.cursor = id === undefined ? '' : 'pointer';
    request();
  }

  function place(event: MouseEvent): Point {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  }

  function press(event: PointerEvent) {
    if (event.button) return;
    canvas.setPointerCapture(event.pointerId);
    const start = place(event);
    pointers.set(event.pointerId, start);
    const isPinch = pointers.size > 1;
    if (isPinch) letGo();
    const dot = isPinch ? undefined : dotAt(start);
    drag = { dot, start, moved: isPinch };
    if (!dot) return;
    hover(dot.id);
    onPress(dot.id);
  }

  function move(event: PointerEvent) {
    const now = place(event);
    const before = pointers.get(event.pointerId);
    if (!before || !drag) {
      if (event.pointerType !== 'touch') hover(dotAt(now)?.id);
      return;
    }
    if (!drag.moved && distance(drag.start, now) < dragStart) return;
    drag.moved = true;
    isFitted = false;
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, now);

    if (other) {
      const by = distance(now, other) / Math.max(1, distance(before, other));
      view = zoom(view, by, middle(before, other), middle(now, other));
    } else if (drag.dot) {
      simulation!.hold(drag.dot.index, toGraph(view, now), !stillness.matches);
      roomy = undefined;
    } else {
      view = zoom(view, 1, before, now);
    }
    request();
  }

  function release(event: PointerEvent) {
    if (!pointers.delete(event.pointerId) || pointers.size || !drag) return;
    const { dot, moved } = drag;
    letGo();
    drag = undefined;
    const isOver = event.type === 'pointerup' && event.pointerType !== 'touch';
    hover(isOver ? dotAt(place(event))?.id : undefined);
    if (!moved && event.type === 'pointerup') onPick(dot?.id);
  }

  function letGo() {
    simulation?.letGo();
    request();
  }

  function wheel(event: WheelEvent) {
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode ? 30 : 1) * (event.ctrlKey ? 5 : 1);
    zoomBy(Math.exp(-pixels / 600), place(event));
  }

  const resized = new ResizeObserver(() => {
    size = canvas.getBoundingClientRect();
    resizeCanvas(window.devicePixelRatio);
    reveal(selected);
    draw(0);
  });
  resized.observe(canvas);
  canvas.addEventListener('pointerdown', press, { signal });
  canvas.addEventListener('pointermove', move, { signal });
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  canvas.addEventListener('pointerleave', () => !drag && hover(), { signal });
  canvas.addEventListener('mousedown', (event) => drag?.dot && event.preventDefault(), { signal });
  canvas.addEventListener('wheel', wheel, { signal, passive: false });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener(
    'change',
    () => {
      colors = readColors();
      sheet = undefined;
      request();
    },
    { signal },
  );

  return {
    update,
    zoomBy,
    fitAll() {
      isFitted = true;
      request();
    },
    select(id?: string) {
      selected = id;
      reveal(id);
      request();
    },
    focus(id?: string) {
      focused = id;
      request();
    },
    next(id: string, key: string) {
      const dot = nextPoint(dots, byId.get(id)!, key);
      reveal(dot?.id);
      return dot?.id;
    },
    stop() {
      stopping.abort();
      resized.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}

function approach(value: number, target: number, passed: number) {
  const by = passed / fadeTime;
  return value < target ? Math.min(target, value + by) : Math.max(target, value - by);
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function middle(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
