import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fit, nextPoint, toGraph, zoom } from '../src/graphView.ts';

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
