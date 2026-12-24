import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filePath, folderTree } from '../src/files.ts';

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
