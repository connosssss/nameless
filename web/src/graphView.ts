export type Point = { x: number; y: number };
export type View = Point & { scale: number };
export type Size = { width: number; height: number };

export const defaultSettings = {
  dotSize: 1,
  lineWidth: 1,
  textFade: 0,
  center: 1,
  repel: 1,
  link: 1,
  distance: 1,
};
export type Settings = typeof defaultSettings;

const minScale = 0.1;
const maxScale = 4;
const maxFitScale = 1.3;
export const labelHeight = 16;

const directions: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

export function toGraph(view: View, { x, y }: Point): Point {
  return { x: (x - view.x) / view.scale, y: (y - view.y) / view.scale };
}

export function zoom(view: View, by: number, from: Point, to = from): View {
  const scale = Math.min(maxScale, Math.max(minScale, view.scale * by));
  const { x, y } = toGraph(view, from);
  return { x: to.x - x * scale, y: to.y - y * scale, scale };
}

export function fit(points: Point[], { width, height }: Size, margin: Size): View {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const scale = Math.max(
    minScale,
    Math.min(
      maxFitScale,
      Math.max(1, width - 2 * margin.width) / (right - left || 1),
      Math.max(1, height - 2 * margin.height) / (bottom - top || 1),
    ),
  );
  return {
    x: width / 2 - ((left + right) / 2) * scale,
    y: height / 2 - ((top + bottom) / 2) * scale,
    scale,
  };
}

export function dotRadius(connections: number) {
  return Math.min(30, 5 + 2 * connections);
}

type Box = { left: number; right: number; top: number; bottom: number };
type Labeled = Point & { id: string; radius: number; labelWidth: number };

export function roomyLabels(dots: Labeled[], scale: number, minRadius = 0): Set<string> {
  const roomy = new Set<string>();
  const rows = new Map<number, Box[]>();
  for (const { id, x, y, radius, labelWidth } of dots.toSorted((a, b) => b.radius - a.radius)) {
    const label = {
      left: x * scale - labelWidth / 2,
      right: x * scale + labelWidth / 2,
      top: (y + radius) * scale,
      bottom: (y + radius) * scale + labelHeight,
    };
    if (radius * scale >= minRadius && isFree(rows, label)) {
      roomy.add(id);
      take(rows, label);
    }
    take(rows, {
      left: (x - radius) * scale,
      right: (x + radius) * scale,
      top: (y - radius) * scale,
      bottom: (y + radius) * scale,
    });
  }
  return roomy;
}

function isFree(rows: Map<number, Box[]>, box: Box) {
  for (let row = rowOf(box.top); row <= rowOf(box.bottom); row++) {
    if (rows.get(row)?.some((other) => overlaps(other, box))) return false;
  }
  return true;
}

function take(rows: Map<number, Box[]>, box: Box) {
  for (let row = rowOf(box.top); row <= rowOf(box.bottom); row++) {
    const taken = rows.get(row);
    if (taken) taken.push(box);
    else rows.set(row, [box]);
  }
}

function rowOf(y: number) {
  return Math.floor(y / labelHeight);
}

function overlaps(a: Box, b: Box) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export function nextPoint<T extends Point>(points: T[], from: T, key: string): T | undefined {
  const direction = directions[key];
  if (!direction) return undefined;
  let next: T | undefined;
  let least = Infinity;
  for (const point of points) {
    const [x, y] = [point.x - from.x, point.y - from.y];
    const ahead = x * direction.x + y * direction.y;
    const aside = Math.abs(x * direction.y - y * direction.x);
    const cost = ahead + 2 * aside;
    if (ahead > 0 && aside <= 2 * ahead && cost < least) [next, least] = [point, cost];
  }
  return next;
}
