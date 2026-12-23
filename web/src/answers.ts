import { request } from './api';

export type Passage = {
  number: number;
  id: string;
  title: string;
  mime: string;
  page: number;
  ord: number;
};

export type Message = { question: string; answer: string; passages: Passage[] };

export type Coverage = 'full' | 'partial' | 'none';

type Event = {
  passages?: Passage[];
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
};

export type Part = { text: string; math?: 'inline' | 'block'; numbers: number[] };

const blockMath = /\s*(?:\$\$(.+?)\$\$|\\\[(.+?)\\\])\s*/;
const inlineMath = /\$((?![\s$])[^$\n]*?[^$\s\\])\$(?!\d)|\\\((.+?)\\\)/;
const citation = /\[(\d+(?:, ?\d+)*)\]/;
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

  let checked: Coverage = 'partial';
  if (!lines.some(isLinked)) checked = 'none';
  else if ((coverage ?? 'full') === 'full' && lines.every(isLinked)) checked = 'full';
  return { coverage: checked, missing, text };
}

export async function askQuestion(
  courseId: string,
  conversationId: string,
  question: string,
  onChange: (message: Message) => void,
): Promise<Message> {
  const response = await request(`/api/courses/${courseId}/ask`, 'POST', { conversationId, question });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let message: Message = { question, answer: '', passages: [] };
  let finishReason: string | undefined;
  let unread = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (unread + value).split('\n');
    unread = lines.pop()!;

    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const { passages, candidates }: Event = JSON.parse(line.slice(5));
      const [candidate] = candidates ?? [];
      const text = (candidate?.content?.parts ?? [])
        .map((part) => (part.thought ? '' : (part.text ?? '')))
        .join('');
      finishReason = candidate?.finishReason ?? finishReason;
      message = {
        question,
        answer: message.answer + text,
        passages: passages ?? message.passages,
      };
    }
    if (message.answer.includes('\n')) onChange(message);
  }

  if (finishReason !== 'STOP' || !readStatus(message.answer).text.trim()) {
    throw new Error("The LLM didn't finish its answer. Try asking again");
  }
  return { ...message, passages: citedPassages(message) };
}
