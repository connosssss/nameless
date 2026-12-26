import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dotRadius, fit, nextPoint, roomyLabels, toGraph, zoom } from '../src/graphView.ts';

const size = { width: 400, height: 300 };
const margin = { width: 50, height: 50 };

test('zooming keeps the spot under the pointer in place, even at the limits', () => {
  const pointer = { x: 120, y: 80 };
  for (const by of [1.5, 0.5, 1000, 0.0001]) {
    const view = { x: 30, y: -20, scale: 0.8 };
    const [before, after] = [toGraph(view, pointer), toGraph(zoom(view, by, pointer), pointer)];
    assert.ok(Math.abs(before.x - after.x) < 1e-9 && Math.abs(before.y - after.y) < 1e-9, `${by}`);
  }
  assert.deepEqual(zoom({ x: 0, y: 0, scale: 1 }, 1, { x: 10, y: 10 }, { x: 15, y: 5 }), {
    x: 5,
    y: -5,
    scale: 1,
  });
});

test('fitting centers the dots inside the margins', () => {
  const points = [{ x: -500, y: 0 }, { x: 500, y: 100 }];
  const view = fit(points, size, margin);
  assert.equal(view.scale, 0.3);
  assert.deepEqual(toGraph(view, { x: 200, y: 150 }), { x: 0, y: 50 });

  const one = fit([{ x: 7, y: 7 }], size, margin);
  assert.deepEqual([one.x + 7 * one.scale, one.y + 7 * one.scale], [200, 150]);
  assert.ok(fit(points, { width: 0, height: 0 }, margin).scale > 0);
});

test('dots grow with their connections, up to a limit', () => {
  assert.ok(dotRadius(0) < dotRadius(1) && dotRadius(1) < dotRadius(8));
  assert.equal(dotRadius(100), dotRadius(1000));
});

test('labels without room give way to better connected concepts until zoomed in', () => {
  const small = { id: 'small', x: 30, y: 6, radius: 5, labelWidth: 80 };
  const big = { id: 'big', x: 0, y: 0, radius: 10, labelWidth: 80 };
  const apart = { id: 'apart', x: 300, y: 0, radius: 5, labelWidth: 80 };
  assert.deepEqual(roomyLabels([small, big, apart], 1), new Set(['big', 'apart']));
  assert.deepEqual(roomyLabels([small, big, apart], 4), new Set(['big', 'small', 'apart']));

  assert.deepEqual(roomyLabels([small, big, apart], 1, 8), new Set(['big']));
  assert.deepEqual(roomyLabels([small, big, apart], 4, 8), new Set(['big', 'small', 'apart']));

  const above = { id: 'above', x: 0, y: -15, radius: 5, labelWidth: 80 };
  assert.deepEqual(roomyLabels([above, big], 1), new Set(['big']));
});

test('shown labels never overlap in a crowded graph', () => {
  const dots = Array.from({ length: 400 }, (_, i) => ({
    id: String(i),
    x: (i * 137) % 900,
    y: (i * 251) % 700,
    radius: 5 + (i % 9) * 3,
    labelWidth: 40 + (i % 7) * 25,
  }));
  const roomy = roomyLabels(dots, 0.8);
  const shown = dots.filter(({ id }) => roomy.has(id));
  assert.ok(shown.length > 20);
  for (const a of shown) {
    for (const b of shown) {
      if (a === b) continue;
      const across = Math.abs(a.x - b.x) * 0.8;
      const down = Math.abs(a.y + a.radius - b.y - b.radius) * 0.8;
      assert.ok(across >= (a.labelWidth + b.labelWidth) / 2 || down >= 16 - 1e-9, `${a.id} ${b.id}`);
    }
  }
});

test('arrow keys go to the nearest dot in that direction', () => {
  const [center, near, far, aside, up] = [
    { x: 0, y: 0 },
    { x: 10, y: 2 },
    { x: 50, y: 0 },
    { x: 6, y: 11 },
    { x: 1, y: -30 },
  ];
  const points = [center, far, aside, near, up];
  assert.equal(nextPoint(points, center, 'ArrowRight'), near);
  assert.equal(nextPoint(points, center, 'ArrowDown'), aside);
  assert.equal(nextPoint(points, center, 'ArrowUp'), up);
  assert.equal(nextPoint(points, center, 'ArrowLeft'), undefined);
  assert.equal(nextPoint(points, center, 'a'), undefined);
});
