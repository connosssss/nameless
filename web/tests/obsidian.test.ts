import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SavedChunk } from '../src/blocks.ts';
import type { CourseMap, MapFile } from '../src/concepts.ts';
import { noteName, vaultNotes, type Note } from '../src/obsidian.ts';

const pdf = 'application/pdf';

function chunk(page: number, content: string, by: SavedChunk['by'] = 'file'): SavedChunk {
  return { page, ord: 0, content, by };
}

function file(id: string, title: string, names: string[], mime = pdf): MapFile {
  const concepts = names.map((name, index) => ({
    name,
    explanation: `About ${name}`,
    places: [{ page: 5, ord: 0 }, { page: 5, ord: 1 }, { page: 99, ord: 0 }],
    related: [{ name: names[(index + 1) % names.length], how: 'leads to' }],
  }));
  return { id, title, mime, ready: true, current: true, linked: true, cut: false, concepts };
}

function vault(course: string, files: MapFile[], chunks: SavedChunk[], changes: Partial<CourseMap> = {}) {
  const texts = new Map(files.map(({ id }) => [id, chunks]));
  return vaultNotes({ course, files, same: [], links: [], ...changes }, texts);
}

function visible(text: string) {
  return text.replace(/\\[!-/:-@[-`{-~]/g, '');
}

function links({ text }: Note) {
  return [...visible(text).matchAll(/\[\[([^\]|#]*)(?:#([^\]|]*))?(?:\|[^\]]*)?\]\]/g)].map(
    ([, name, heading]) => ({ name, heading }),
  );
}

function text(notes: Note[], path: string) {
  const found = notes.find((note) => note.path === path);
  assert.ok(found, `${path} is not in ${notes.map((note) => note.path)}`);
  return found.text;
}

function checkLinks(notes: Note[]) {
  const names = notes.map(({ path }) => path.split('/').at(-1)!.slice(0, -3));
  const key = (name: string) => name.normalize('NFC').toLowerCase();
  assert.equal(new Set(names.map(key)).size, notes.length, 'two notes have the same name');

  for (const [index, name] of names.entries()) {
    assert.doesNotMatch(name, /[*"\\/<>:|?#^[\]\p{Cc}\p{Cs}]|^[. ]|[. ]$|^$/u);
    assert.doesNotMatch(name, /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i);
    assert.ok(new TextEncoder().encode(notes[index].path.split('/').at(-1)).length <= 255);
  }
  for (const note of notes) {
    for (const { name, heading } of links(note)) {
      const target = notes[names.findIndex((other) => key(other) === key(name))];
      assert.ok(target, `${note.path} links to a missing note: ${name}`);
      if (!heading) continue;
      const headings = target.text.split('\n').filter((line) => /^#+ /.test(line));
      const same = headings.filter((line) => line.replace(/^#+ /, '') === heading);
      assert.equal(same.length, 1, `${note.path} links to ${name}#${heading}`);
    }
  }
}

const nastyNames = [
  'CON',
  'nul.txt',
  'Work: part 1/2',
  'Work part 1 2',
  'energy',
  'Energy',
  'Energy (2)',
  'Physics',
  'Chapter 6',
  'Chapter 6.md',
  'photo.png',
  'Caf\u00e9',
  'Cafe\u0301',
  '🚀 Rockets',
  '👩‍👩‍👧‍👦'.repeat(40),
  '???',
  '...',
  'x'.repeat(300),
  '`a` $b$ %%',
  '[[Energy]]',
  'Page 5',
];

const nastyText = [
  '# Page 5',
  '## Page: 5',
  '# Real heading',
  '\\# Page 5',
  '[[x]] and ![[y]] and \\[[z]]',
  '%%hidden%% #tag $5 and $6 ==mark== ~~gone~~ <b>bold</b> &lt; `code`',
  '    indented\n\ttabbed\n-\t\tlisted',
  'Page 5\n===\nPage 5\n---\n> quote ^2',
  '| a | b |\n|---|---|\nNUM_BANKS _x_ *y*',
].join('\n\n');

test('every link in a vault opens a real note and page, whatever the names and text are', () => {
  const files = [
    file('a', 'Chapter 6', nastyNames),
    file('b', 'chapter 6', nastyNames),
    file('c', 'Physics', nastyNames, 'text/plain'),
  ];
  const same = [[{ id: 'a', name: 'Energy' }, { id: 'b', name: 'Energy' }]];
  const ends = { from: { id: 'a', name: 'CON' }, to: { id: 'b', name: 'CON' } };
  const notes = vault('Physics', files, [chunk(4, nastyText), chunk(5, nastyText)], {
    same,
    links: [{ ...ends, how: 'is [[not]] %%' }],
  });
  assert.equal(notes.length, 3 + nastyNames.length * 3 - 1);
  checkLinks(notes);

  assert.ok(notes.every(({ path }) => /^(Files|Concepts)\//.test(path)));
  for (const note of notes.filter(({ path }) => path.startsWith('Files/'))) {
    assert.deepEqual(links(note), []);
  }
});

test('names are safe and stay readable', () => {
  const cases = [
    ['Work: part 1/2', 'Work part 1 2'],
    ['con', '_con'],
    ['Console', 'Console'],
    ['Chapter 1.5', 'Chapter 1.5'],
    ['notes.md', 'notes md'],
    [' ..a\u0000\tb. ', 'a b'],
    ['<>', 'Untitled'],
    ['x'.repeat(79) + '🚀', 'x'.repeat(79)],
  ];
  for (const [name, safe] of cases) assert.equal(noteName(name), safe);
});

test('a concept note has its explanations, connections and pages', () => {
  const files = [file('a', 'Chapter 6', ['Work', 'Energy']), file('b', 'Notes', ['Work'], 'text/plain')];
  const same = [[{ id: 'a', name: 'Work' }, { id: 'b', name: 'Work' }]];
  const notes = vault('Physics', files, [chunk(5, 'Text')], { same });
  assert.equal(
    text(notes, 'Concepts/Work.md'),
    [
      'About Work',
      'From [[Chapter 6]]: [[Chapter 6#Page 5|Page 5]]',
      'About Work',
      'From [[Notes]]',
      '## Connections',
      '- Work leads to [[Energy]]\n',
    ].join('\n\n'),
  );
  assert.match(text(notes, 'Concepts/Energy.md'), /^- \[\[Work\]\] leads to Energy$/m);
});

test('file text keeps its headings and cannot become links, tags or code', () => {
  const chunks = [chunk(5, nastyText), chunk(6, 'Scan', 'rough')];
  const note = text(vault('Physics', [file('a', 'Chapter 6', [])], chunks), 'Files/Chapter 6.md');
  const lines = note.split('\n');
  assert.deepEqual(
    lines.filter((line) => /^#+ /.test(line)),
    ['## Page 5', '### Real heading', '## Page 6'],
  );
  assert.ok(lines.includes('\\[\\[x\\]\\] and !\\[\\[y\\]\\] and \\\\\\[\\[z\\]\\]'));
  assert.ok(lines.includes('\u00a0\u00a0\u00a0\u00a0indented') && lines.includes('- listed'));
  assert.ok(lines.includes('\\=\\=\\=') && lines.includes('\\---') && lines.includes('\\> quote \\^2'));
  assert.ok(lines.some((line) => line.startsWith('\\%\\%hidden\\%\\% \\#tag \\$5')));
  assert.ok(lines.includes('NUM_BANKS \\_x\\_ \\*y\\*'));
  assert.match(note, /## Page 6\n\n\*Read from an unclear picture.*\*\n\nScan\n$/);
});
