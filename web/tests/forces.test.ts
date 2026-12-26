import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSimulation, startPoint } from '../src/forces.ts';
import { defaultSettings } from '../src/graphView.ts';

const links: [number, number][] = [[0, 1], [0, 2], [0, 3], [4, 5]];

function settle(settings = defaultSettings, starts = [0, 1, 2, 3, 4, 5, 6].map(startPoint)) {
  const bodies = starts.map((point) => ({ ...point, weight: 7, radius: 7 }));
  const simulation = createSimulation(bodies, links);
  simulation.configure(settings, 1);
  simulation.run(Infinity);
  return { bodies, simulation };
}

function length(bodies: { x: number; y: number }[], a: number, b: number) {
  return Math.hypot(bodies[a].x - bodies[b].x, bodies[a].y - bodies[b].y);
}

test('the graph comes to rest with no dots touching and linked dots closer together', () => {
  const { bodies, simulation } = settle();
  assert.ok(!simulation.isMoving());
  for (let a = 0; a < bodies.length; a++) {
    for (let b = a + 1; b < bodies.length; b++) assert.ok(length(bodies, a, b) > 14, `${a} ${b}`);
  }
  assert.ok(length(bodies, 4, 5) < length(bodies, 4, 6));
});

test('each force setting moves the dots the way its name says', () => {
  const spread = (settings = defaultSettings) =>
    settle(settings).bodies.reduce((sum, { x, y }) => sum + Math.hypot(x, y), 0);
  const between = (settings = defaultSettings) => length(settle(settings).bodies, 4, 5);
  assert.ok(spread({ ...defaultSettings, repel: 3 }) > spread());
  assert.ok(spread({ ...defaultSettings, center: 3 }) < spread());
  assert.ok(between({ ...defaultSettings, distance: 3 }) > between());
  assert.ok(between({ ...defaultSettings, link: 0 }) > between());
});

test('dots in the same spot come apart', () => {
  const { bodies } = settle(defaultSettings, Array(7).fill({ x: 5, y: 5 }));
  assert.ok(bodies.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
  assert.ok(length(bodies, 0, 6) > 14);
});

test('a held dot stays where it is put while the others follow, until it is let go', () => {
  const { bodies, simulation } = settle();
  const before = { ...bodies[1] };
  simulation.hold(0, { x: 900, y: 900 }, true);
  simulation.step(60, Infinity);
  assert.deepEqual([bodies[0].x, bodies[0].y], [900, 900]);
  assert.ok(bodies[1].x > before.x && bodies[1].y > before.y);
  simulation.letGo();
  simulation.run(Infinity);
  assert.ok(bodies[0].x < 900 && !simulation.isMoving());
});
