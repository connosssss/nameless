import assert from 'node:assert/strict';
import { test } from 'node:test';
import katex from 'katex';
import { formulaHtml } from '../src/formula.ts';

const drawn = (html: string) => html.replace(/<annotation.*?<\/annotation>/gs, '');

function same(tex: string, answer: string, expected: string) {
  const html = katex.renderToString(expected, { displayMode: true, throwOnError: true });
  assert.equal(drawn(formulaHtml(tex, true, answer)), drawn(html), tex);
}

test('a letter written as a command is drawn the way the answer writes it elsewhere', () => {
  const torque = '\\vec{\\tau} = \\vec{r} \\times \\F';
  same(torque, `the force vector $\\vec{F}$ [5]:\n$$${torque}$$`, '\\vec{\\tau} = \\vec{r} \\times {\\vec{F}}');
  same('\\F_{net} = m\\q', '$\\mathbf{F}$ and $\\mathbf q$', '{\\mathbf{F}}_{net} = m{\\mathbf{q}}');
});

test('a letter written as a command is a plain letter when nothing says otherwise', () => {
  same('\\F = ma', '$F$', '{F} = ma');
  same('\\F = ma', '$\\vec{F}$ or $\\mathbf{F}$', '{F} = ma');
  same('\\F = ma', '$\\vec{Fx}$ and $\\frac{F}{m}$', '{F} = ma');
});

test('real commands stay as they are and other mistakes are still marked', () => {
  same('\\S 5, \\R, \\frac{1}{2}', '$\\vec{S}$', '\\S 5, \\R, \\frac{1}{2}');
  for (const tex of ['\\notacommand x', '\\frac{1}{']) {
    assert.match(formulaHtml(tex, true, ''), /#cc0000/);
  }
});
