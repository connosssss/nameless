import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildGraph,
  connections,
  filesToRead,
  needsLinks,
  type CourseMap,
  type MapFile,
} from '../src/concepts.ts';

function file(id: string, concepts: [string, ...string[]][] | null, changes: Partial<MapFile> = {}): MapFile {
  return {
    id,
    title: id,
    mime: 'application/pdf',
    ready: true,
    current: true,
    linked: true,
    cut: false,
    concepts:
      concepts?.map(([name, ...related]) => ({
        name,
        explanation: `${name} in ${id}`,
        places: [{ page: 1, ord: 0 }],
        related: related.map((name) => ({ name, how: 'uses' })),
      })) ?? null,
    ...changes,
  };
}

function map(files: MapFile[], changes: Partial<CourseMap> = {}): CourseMap {
  return { course: 'Physics', files, same: [], links: [], ...changes };
}

function shown(map: CourseMap) {
  const { concepts, links } = buildGraph(map);
  return {
    concepts: concepts.map(({ name, parts }) => `${name}: ${parts.map(({ file }) => file.id)}`),
    links: links.map(({ from, to, how }) => `${from.name} ${how} ${to.name}`),
  };
}

test('the same idea in two files is one concept with both explanations and all links', () => {
  const files = [file('a', [['Work', 'Energy'], ['Energy']]), file('b', [['Energy'], ['Torque', 'Energy']])];
  const same = [[{ id: 'a', name: 'Energy' }, { id: 'b', name: 'Energy' }]];
  assert.deepEqual(shown(map(files, { same })), {
    concepts: ['Work: a', 'Energy: a,b', 'Torque: b'],
    links: ['Work uses Energy', 'Torque uses Energy'],
  });
  assert.equal(shown(map(files)).concepts.length, 4);
});

test('a pair is joined once, and never with itself', () => {
  const files = [file('a', [['Work', 'Energy'], ['Energy', 'Work', 'Energy']])];
  assert.deepEqual(shown(map(files)).links, ['Work uses Energy']);
});

test('links and merges to a deleted or changed file are left out', () => {
  const files = [file('a', [['Work', 'Gone']])];
  const work = { id: 'a', name: 'Work' };
  const missing = [{ id: 'b', name: 'Torque' }, { id: 'a', name: 'Old name' }];
  const links = missing.map((to) => ({ from: work, to, how: 'uses' }));
  assert.deepEqual(shown(map(files, { same: [[...missing, work], missing], links })), {
    concepts: ['Work: a'],
    links: [],
  });
});

test('connections are found from both ends', () => {
  const graph = buildGraph(map([file('a', [['Work', 'Energy'], ['Energy'], ['Mass']])]));
  assert.deepEqual(graph.concepts.map((concept) => connections(graph, concept).length), [1, 1, 0]);
});

test('only new or changed files are read, and links are made only when files changed', () => {
  const old = file('a', [['Work']]);
  const changed = file('b', [['Energy']], { current: false });
  const unread = file('c', null, { current: false, linked: false });
  const unfinished = file('d', null, { current: false, ready: false, linked: false });
  assert.deepEqual(filesToRead(map([old, changed, unread, unfinished])).map(({ id }) => id), ['b', 'c']);

  assert.equal(needsLinks(map([old, file('b', [['Energy']])])), false);
  assert.equal(needsLinks(map([old, file('b', [['Energy']], { linked: false })])), true);
  assert.equal(needsLinks(map([file('a', [['Work']], { linked: false }), unread])), false);
});
