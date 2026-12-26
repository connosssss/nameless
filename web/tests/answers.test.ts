import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerParts, checkedStatus, citedPassages, readStatus } from '../src/answers.ts';

const passages = [1, 2, 3].map((number) => ({
  number,
  id: `file-${number}`,
  title: 'Notes',
  mime: 'application/pdf',
  page: number,
  ord: 0,
}));

function message(answer: string) {
  return { question: 'Why?', answer, passages };
}

function cited(answer: string) {
  return citedPassages(message(answer)).map(({ number }) => number);
}

function shown(answer: string) {
  return answerParts(answer)
    .filter(({ text }) => text)
    .map(({ text, math, numbers }) => {
      if (math) return `${math}<${text}>`;
      return numbers.length ? `link<${numbers}>` : text;
    })
    .join('|');
}

test('the status line is read and taken off the answer', () => {
  const cases: [string, string | undefined, string | undefined, string][] = [
    ['Status: full\n\nHi [1]', 'full', undefined, 'Hi [1]'],
    ['Status: partial - who coined it\n\nHi', 'partial', 'who coined it', 'Hi'],
    ['Status: none - x-ray use\n- one\n- two', 'none', 'x-ray use', '- one\n- two'],
    ['Status: none -\n\nHi', 'none', '', 'Hi'],
    ['Status: full', 'full', undefined, ''],
    ['Old answer [2]', undefined, undefined, 'Old answer [2]'],
  ];
  for (const [answer, coverage, missing, text] of cases) {
    assert.deepEqual(readStatus(answer), { coverage, missing, text });
  }
});

test('formulas and links are found', () => {
  assert.equal(
    shown('Theorem [2]:\n$$W = \\frac{1}{2}mv^2$$\n\nNext'),
    'Theorem |link<2>|:|block<W = \\frac{1}{2}mv^2>|Next',
  );
  assert.equal(shown('so $x$ and \\(y_1\\) [1, 3].'), 'so |inline<x>| and |inline<y_1>| |link<1,3>|.');
  assert.equal(shown('\\[a\nb\\]'), 'block<a\nb>');
  assert.equal(shown('$x$[3]'), 'inline<x>|link<3>');
  assert.equal(shown('[1][2]'), 'link<1>|link<2>');
});

test('prices, roots, code and unfinished formulas are left alone', () => {
  for (const text of ['costs $5 and $10, or $5-$10', 'half $$x = ', 'arr[1] is second', 'plain']) {
    assert.equal(shown(text), text);
  }
  assert.equal(shown('$\\sqrt[3]{x}$'), 'inline<\\sqrt[3]{x}>');
});

test('only passages the answer links to are kept', () => {
  assert.deepEqual(cited('Status: partial - [2]\n\nHi [1]'), [1]);
  assert.deepEqual(cited('$\\sqrt[3]{x}$ [2]'), [2]);
  assert.deepEqual(cited('Status: none - arrays\n\narr[1] is second'), []);
  assert.deepEqual(cited('A [1, 3]. B [9].'), [1, 3]);
});

test('a status that does not match the links is corrected', () => {
  const cases: [string, string][] = [
    ['Status: full\n\nA [1]. B [3].', 'full'],
    ['Status: full\n\nA.', 'none'],
    ['Status: full\n\nA [7].', 'none'],
    ['Status: full\n\nA [1].\n\nB.', 'partial'],
    ['Status: partial - x\n\nA.', 'none'],
    ['Status: partial - x\n\nA [1].', 'full'],
    ['Status: partial - x\n\nA [1].\n\nB.', 'partial'],
    ['Status: none - x\n\nA [1].', 'partial'],
    ['Status: none - x\n\nA.', 'none'],
    ['Status: none - x\n\narr[1] is second.', 'none'],
    ['Old answer [1].', 'full'],
    ['Old answer.', 'none'],
    ['Old [1].\nMore.', 'partial'],
  ];
  for (const [answer, coverage] of cases) {
    assert.equal(checkedStatus(message(answer)).coverage, coverage, answer);
  }
  assert.equal(checkedStatus(message('Status: none - x\n\nA [1].')).missing, 'x');
});

test('an answer that is mostly linked counts as covered and keeps what is missing', () => {
  const mostly = 'A [1].\n\nB [2].\n\nC.';
  assert.equal(checkedStatus(message(`Status: full\n\n${mostly}`)).coverage, 'full');
  assert.equal(checkedStatus(message(`Status: full\n\n${mostly}\n\nD.`)).coverage, 'partial');
  assert.equal(checkedStatus(message(`Status: none - x\n\n${mostly}`)).coverage, 'partial');
  const { coverage, missing } = checkedStatus(message(`Status: partial - x\n\n${mostly}`));
  assert.deepEqual([coverage, missing], ['full', 'x']);
});

test('lists and formulas share the link on the line that introduces them', () => {
  const cases: [string, string][] = [
    ['The phases are:\n- A [1]\n- B [3]', 'full'],
    ['The phases are:\n\n- A [1]\n- B', 'partial'],
    ['- Kinetic energy [1]:\n$$K = \\frac{1}{2}mv^2$$', 'full'],
    ['- Kinetic energy [1]:\n\n$$\nK:\n= 1\n$$\n\nwhere $K$ is energy.\n- B [3]', 'full'],
    ['Steps [1]:\n$$a$$\n$$b$$', 'full'],
    ['- A [1]\n- Ideal gas law:\n$$PV = nRT$$', 'partial'],
    ['A [1].\n\n$$x$$', 'partial'],
    ['Cube root $\\sqrt[3]{x}$.', 'none'],
  ];
  for (const [text, coverage] of cases) {
    assert.equal(checkedStatus(message(`Status: full\n\n${text}`)).coverage, coverage, text);
  }
});
