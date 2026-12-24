export type Point = { x: number; y: number };
export type View = Point & { scale: number };
export type Size = { width: number; height: number };

const minScale = 0.1;
const maxScale = 4;
const maxFitScale = 1.3;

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
