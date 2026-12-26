export type Passage = {
  number: number;
  id: string;
  folder?: string;
  title: string;
  mime: string;
  page: number;
  ord: number;
};

export type Message = { question: string; answer: string; passages: Passage[] };

export type Coverage = 'full' | 'partial' | 'none';

export type Part = { text: string; math?: 'inline' | 'block'; numbers: number[] };

const blockMath = /\s*(?:\$\$(.+?)\$\$|\\\[(.+?)\\\])\s*/;
const inlineMath = /\$((?![\s$])[^$\n]*?[^$\s\\])\$(?!\d)|\\\((.+?)\\\)/;
const citation = /(?<!\w)\[(\d+(?:, ?\d+)*)\]/;
const special = new RegExp(
  [blockMath, inlineMath, citation].map(({ source }) => source).join('|'),
  'gs',
);

const statusLine = /^\s*Status: (full|partial|none)\b[ .]*(?:[-–—:] *(.*))?(?:\n\s*|$)/i;

export function readStatus(answer: string) {
  const match = answer.match(statusLine);
  return {
    coverage: match?.[1].toLowerCase() as Coverage | undefined,
    missing: match?.[2]?.trim(),
    text: answer.slice(match?.[0].length ?? 0),
  };
}

export function answerParts(answer: string): Part[] {
  const parts: Part[] = [];
  let end = 0;
  for (const match of answer.matchAll(special)) {
    const block = match[1] ?? match[2];
    const inline = match[3] ?? match[4];
    parts.push({ text: answer.slice(end, match.index), numbers: [] });
    if (block) parts.push({ text: block, math: 'block', numbers: [] });
    else if (inline) parts.push({ text: inline, math: 'inline', numbers: [] });
    else parts.push({ text: match[0], numbers: match[5].split(',').map(Number) });
    end = match.index + match[0].length;
  }
  return [...parts, { text: answer.slice(end), numbers: [] }];
}

export function citedPassages({ answer, passages }: Message) {
  const numbers = new Set(answerParts(readStatus(answer).text).flatMap(({ numbers }) => numbers));
  return passages.filter(({ number }) => numbers.has(number));
}

const MOSTLY_LINKED = 2 / 3;

const formulas =
  /(?:\$\$.+?\$\$|\\\[.+?\\\])(?:\s*\n\s*(?=where\b|here\b|with\b|in this\b|\$\$|\\\[))?/gis;

export function checkedStatus(message: Message) {
  const { coverage, missing, text } = readStatus(message.answer);
  const isLinked = (line: string) => citedPassages({ ...message, answer: line }).length > 0;
  const lines = text
    .replace(formulas, 'formula ')
    .replace(/:\s*\n\s*/g, ': ')
    .split('\n')
    .filter((line) => /[\p{L}\p{N}]/u.test(line));

  const linked = lines.filter(isLinked).length / lines.length;
  let checked: Coverage = 'partial';
  if (!linked) checked = 'none';
  else if (coverage !== 'none' && linked >= MOSTLY_LINKED) checked = 'full';
  return { coverage: checked, missing, text };
}
