import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanFolder, filePath, folderPaths, folderTree, hasFiles, withoutFolder } from '../src/files.ts';

test('files are grouped into nested folders in order', () => {
  const files = [
    { id: 1, folder: '' },
    { id: 2, folder: 'Week 10' },
    { id: 3, folder: 'Exams/2024' },
    { id: 4, folder: 'Week 2' },
    { id: 5, folder: 'Exams' },
    { id: 6, folder: 'Notes/2024' },
    { id: 7, folder: 'Exams/2024' },
  ];
  assert.deepEqual(folderTree(files), {
    name: '',
    folders: [
      {
        name: 'Exams',
        folders: [{ name: '2024', folders: [], files: [files[2], files[6]] }],
        files: [files[4]],
      },
      { name: 'Notes', folders: [{ name: '2024', folders: [], files: [files[5]] }], files: [] },
      { name: 'Week 2', folders: [], files: [files[3]] },
      { name: 'Week 10', folders: [], files: [files[1]] },
    ],
    files: [files[0]],
  });
});

test('files without folders stay a plain list', () => {
  const files = [{ folder: '' }, { folder: '' }];
  assert.deepEqual(folderTree(files), { name: '', folders: [], files });
});

test('a path has the folder only when there is one', () => {
  assert.equal(filePath({ folder: 'Exams/2024', title: 'Midterm' }), 'Exams/2024/Midterm');
  assert.equal(filePath({ folder: '', title: 'Midterm' }), 'Midterm');
  assert.equal(filePath({ title: 'Midterm' }), 'Midterm');
});

test('empty folders sit in the tree beside folders with files', () => {
  const tree = folderTree([{ folder: 'Exams/2024' }], ['Week 1', 'Exams', 'Exams/2025']);
  assert.deepEqual(folderPaths(tree), ['Exams', 'Exams/2024', 'Exams/2025', 'Week 1']);
  assert.deepEqual(tree.folders.map(hasFiles), [true, false]);
});

test('a new folder name is cleaned the way the API cleans it', () => {
  assert.equal(cleanFolder('  Exams / Week\t 1/ '), 'Exams/Week 1');
  assert.equal(cleanFolder('   '), '');
  assert.throws(() => cleanFolder('Exams/..'));
  assert.throws(() => cleanFolder('a'.repeat(501)));
});

test('removing a folder takes its inner folders and keeps its parent', () => {
  assert.deepEqual(withoutFolder(['A/B', 'A/B/C', 'A/Bee'], 'A/B'), ['A/Bee', 'A']);
  assert.deepEqual(withoutFolder(['A', 'B'], 'A'), ['B']);
});
