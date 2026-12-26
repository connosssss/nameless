import type { Point, Settings } from './graphView.ts';

export type Body = Point & { weight: number; radius: number };
export type Simulation = ReturnType<typeof createSimulation>;

const least = 0.001;
const cooling = 1 - least ** (1 / 300);
const friction = 0.6;
const reach = 1500 ** 2;
const gap = 20;

export function startPoint(index: number): Point {
  const away = 10 * Math.sqrt(0.5 + index);
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  return { x: away * Math.cos(angle), y: away * Math.sin(angle) };
}

export function createSimulation(bodies: Body[], links: [number, number][]) {
  const count = bodies.length;
  const x = Float64Array.from(bodies, (body) => body.x);
  const y = Float64Array.from(bodies, (body) => body.y);
  const vx = new Float64Array(count);
  const vy = new Float64Array(count);
  const push = new Float64Array(count);
  const room = new Float64Array(count);
  const ahead = new Float64Array(count);
  const order = Int32Array.from(bodies, (_, i) => i);
  const from = Int32Array.from(links, ([a]) => a);
  const to = Int32Array.from(links, ([, b]) => b);
  const pull = new Float64Array(links.length);
  const rest = new Float64Array(links.length);
  const share = new Float64Array(links.length);
  let sideways = 0;
  let upright = 0;
  let widest = 0;
  let heat = 1;
  let target = 0;
  let held = -1;

  const degrees = new Int32Array(count);
  for (const [a, b] of links) {
    degrees[a]++;
    degrees[b]++;
  }

  function configure({ center, repel, link, distance }: Settings, shape: number) {
    sideways = 0.06 * shape * center;
    upright = (0.06 / shape) * center;
    widest = 0;
    bodies.forEach(({ weight, radius }, i) => {
      push[i] = 80 * weight * repel;
      room[i] = radius + gap;
      widest = Math.max(widest, room[i]);
    });
    links.forEach(([a, b], i) => {
      pull[i] = Math.min(1, link / Math.min(degrees[a], degrees[b]));
      rest[i] = distance * (40 + 2 * (bodies[a].weight + bodies[b].weight));
      share[i] = degrees[a] / (degrees[a] + degrees[b]);
    });
  }

  function pullLinks() {
    for (let i = 0; i < from.length; i++) {
      const a = from[i];
      const b = to[i];
      const dx = x[b] + vx[b] - x[a] - vx[a] || 1e-6;
      const dy = y[b] + vy[b] - y[a] - vy[a] || 1e-6;
      const length = Math.sqrt(dx * dx + dy * dy);
      const by = ((length - rest[i]) / length) * heat * pull[i];
      vx[b] -= dx * by * share[i];
      vy[b] -= dy * by * share[i];
      vx[a] += dx * by * (1 - share[i]);
      vy[a] += dy * by * (1 - share[i]);
    }
  }

  function pushApart() {
    for (let i = 0; i < count; i++) {
      const xi = x[i];
      const yi = y[i];
      const pushing = push[i] * heat;
      let ax = 0;
      let ay = 0;
      for (let j = i + 1; j < count; j++) {
        const dx = x[j] - xi;
        const dy = y[j] - yi;
        const square = dx * dx + dy * dy;
        if (square >= reach) continue;
        const by = square < 1 ? 1 / Math.sqrt(square + 1e-12) : 1 / square;
        const pushed = push[j] * by;
        ax += dx * pushed;
        ay += dy * pushed;
        vx[j] += dx * pushing * by;
        vy[j] += dy * pushing * by;
      }
      vx[i] -= ax * heat;
      vy[i] -= ay * heat;
    }
  }

  function pullToCenter() {
    for (let i = 0; i < count; i++) {
      vx[i] -= x[i] * sideways * heat;
      vy[i] -= y[i] * upright * heat;
    }
  }

  function sortAcross() {
    for (let i = 0; i < count; i++) ahead[i] = x[i] + vx[i];
    for (let i = 1; i < count; i++) {
      const body = order[i];
      let at = i;
      for (; at > 0 && ahead[order[at - 1]] > ahead[body]; at--) order[at] = order[at - 1];
      order[at] = body;
    }
  }

  function separate() {
    sortAcross();
    for (let from = 0; from < count; from++) {
      const i = order[from];
      const limit = ahead[i] + room[i] + widest;
      for (let next = from + 1; next < count; next++) {
        const j = order[next];
        if (ahead[j] > limit) break;
        const dx = x[i] + vx[i] - x[j] - vx[j] || 1e-6;
        const dy = y[i] + vy[i] - y[j] - vy[j] || 1e-6;
        const square = dx * dx + dy * dy;
        const needed = room[i] + room[j];
        if (square >= needed * needed) continue;
        const length = Math.sqrt(square);
        const by = (needed - length) / length;
        const part = room[j] ** 2 / (room[i] ** 2 + room[j] ** 2);
        vx[i] += dx * by * part;
        vy[i] += dy * by * part;
        vx[j] -= dx * by * (1 - part);
        vy[j] -= dy * by * (1 - part);
      }
    }
  }

  function tick() {
    heat += (target - heat) * cooling;
    pullLinks();
    pushApart();
    pullToCenter();
    separate();
    for (let i = 0; i < count; i++) {
      if (i === held) {
        vx[i] = vy[i] = 0;
        continue;
      }
      x[i] += vx[i] *= friction;
      y[i] += vy[i] *= friction;
    }
  }

  function isMoving() {
    return heat >= least || target > 0;
  }

  function place() {
    for (let i = 0; i < count; i++) {
      bodies[i].x = x[i];
      bodies[i].y = y[i];
    }
  }

  return {
    configure,
    isMoving,
    run(milliseconds: number) {
      const end = performance.now() + milliseconds;
      while (isMoving() && performance.now() < end) tick();
      place();
    },
    step(ticks: number, milliseconds: number) {
      const start = performance.now();
      for (let done = 0; done < ticks && isMoving(); done++) {
        const spent = performance.now() - start;
        if (done && spent + spent / done > milliseconds) break;
        tick();
      }
      place();
    },
    warm(to: number) {
      heat = Math.max(heat, to);
    },
    hold(index: number, point: Point, isLive: boolean) {
      held = index;
      x[index] = point.x;
      y[index] = point.y;
      target = isLive ? 0.3 : 0;
      place();
    },
    letGo() {
      held = -1;
      target = 0;
    },
  };
}
