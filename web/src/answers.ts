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

type Event = {
  passages?: Passage[];
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
};

const citation = /(\[\d+(?:, ?\d+)*\])/;

export function answerParts(answer: string) {
  return answer.split(citation).map((text, index) => ({
    text,
    numbers: index % 2 ? text.match(/\d+/g)!.map(Number) : [],
  }));
}

export function citedPassages({ answer, passages }: Message) {
  const numbers = new Set(answerParts(answer).flatMap(({ numbers }) => numbers));
  return passages.filter(({ number }) => numbers.has(number));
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
    onChange(message);
  }

  if (finishReason !== 'STOP' || !message.answer.trim()) {
    throw new Error("The LLM didn't finish its answer. Try asking again");
  }
  return { ...message, passages: citedPassages(message) };
}
