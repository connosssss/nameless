import 'katex/dist/katex.min.css';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  answerParts,
  checkedStatus,
  citedPassages,
  readStatus,
  type Message,
  type Passage,
} from './answers';
import { api, errorText, request } from './api';
import { filePath, placeLabel } from './files';
import { formulaHtml } from './formula';
import { ErrorMessage, Icon } from './ui';

type Event = {
  passages?: Passage[];
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
};

const coverageLabels = {
  full: 'Covered in files',
  partial: 'Partially covered in files',
  none: 'Not covered in files',
};

const unlinkedNotes = {
  full: '',
  partial: 'Some of this answer has no link to your files.',
  none: 'This answer has no links to your files.',
};

const coverageDots = {
  full: 'bg-accent',
  partial: 'border-2 border-accent',
  none: 'border-2 border-body',
};

export default function Ask({
  courseId,
  conversationId,
  onSaved,
}: {
  courseId: string;
  conversationId: string;
  onSaved: () => Promise<void>;
}) {
  const path = `/api/courses/${courseId}/conversations/${conversationId}`;
  const [messages, setMessages] = useState<Message[]>();
  const [saved, setSaved] = useState(false);
  const [reply, setReply] = useState<Message>();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const isAtEnd = useRef(true);

  useLayoutEffect(() => {
    const box = scroller.current;
    if (box && isAtEnd.current) box.scrollTop = box.scrollHeight;
  }, [messages, reply, error]);

  useEffect(() => {
    let ignore = false;
    api<Message[]>(path).then(
      (messages) => {
        if (ignore) return;
        setMessages(messages);
        setSaved(messages.length > 0);
      },
      (e) => !ignore && setError(errorText(e)),
    );

    return () => {
      ignore = true;
    };
  }, [path]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = typed.trim();
    if (!question || busy) return;
    let isAnswered = false;
    isAtEnd.current = true;
    setBusy(true);
    setError('');
    setTyped('');
    setReply({ question, answer: '', passages: [] });

    try {
      const message = await askQuestion(courseId, conversationId, question, setReply);
      setMessages((messages) => [...(messages ?? []), message]);
      setReply(undefined);
      isAnswered = true;
      await api(path, 'POST', { ...message, followUp: saved }).catch((e) => {
        throw new Error(`This answer wasn't saved. ${errorText(e)}`);
      });
      setSaved(true);
      if (!saved) onSaved().catch(() => {});
    } catch (e) {
      setError(errorText(e));
      if (!isAnswered) setTyped((typed) => typed || question);
    } finally {
      setBusy(false);
    }
  }

  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form!.requestSubmit();
  }

  function followEnd() {
    const box = scroller.current!;
    if (box.clientHeight) isAtEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  }

  const isNew = messages?.length === 0 && !reply;

  return (
    <div className={`flex h-full flex-col ${isNew ? 'justify-center pb-[12vh]' : ''}`}>
      <div
        ref={scroller}
        onScroll={followEnd}
        className={`min-h-0 overflow-y-auto ${isNew ? '' : 'flex-1'}`}
      >
        <div className="mx-auto grid max-w-3xl gap-12 px-6 py-8">
          {!messages && !error && <p>Loading…</p>}
          {messages?.map((message, index) => (
            <Exchange key={index} courseId={courseId} message={message} />
          ))}
          {reply && <Exchange courseId={courseId} message={reply} writing />}
          {busy && !reply?.answer && <p role="status" className="-mt-8">Thinking…</p>}
          {error && <ErrorMessage>{error}</ErrorMessage>}
        </div>
      </div>
      {messages && (
        <form className="mx-auto w-full max-w-3xl px-4 pb-4" onSubmit={submit}>
          <div className="flex items-end gap-2 rounded-xl border border-line bg-page p-2 focus-within:border-body">
            <textarea
              aria-label="Question"
              placeholder="Ask a question"
              className="field-sizing-content max-h-48 min-h-9 min-w-0 flex-1 resize-none px-2 py-1.5 text-heading outline-none placeholder:text-body"
              rows={1}
              maxLength={2000}
              required
              autoFocus={!document.activeElement?.matches('input')}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={sendOnEnter}
            />
            <button
              type="submit"
              aria-label="Ask"
              title="Ask"
              disabled={busy || !typed.trim()}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-heading text-page hover:opacity-90 disabled:cursor-default disabled:bg-heading/10 disabled:text-body disabled:hover:opacity-100"
            >
              <Icon name="send" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

type ExchangeProps = { courseId: string; message: Message; writing?: boolean };

function Exchange({ courseId, message, writing = false }: ExchangeProps) {
  const cited = citedPassages(message);
  const citedFiles = [...new Set(cited.map(({ id }) => id))].map((id) =>
    cited.filter((passage) => passage.id === id),
  );
  const status = writing ? readStatus(message.answer) : checkedStatus(message);
  const { coverage, missing, text: answer } = status;
  const link = ({ id, page, ord }: Passage) => `#/courses/${courseId}/files/${id}/${page}/${ord}`;

  return (
    <section className="grid min-w-0 gap-4">
      <h2 className="rounded-md bg-heading/7 px-4 py-3 text-lg whitespace-pre-wrap wrap-anywhere text-heading">
        {message.question}
      </h2>
      {coverage && (
        <div className="flex gap-2 text-sm wrap-anywhere">
          <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${coverageDots[coverage]}`} />
          <div className="min-w-0">
            <p>{coverageLabels[coverage]}</p>
            {(missing || (coverage !== 'full' && !writing)) && (
              <p>
                {missing
                  ? `${coverage === 'full' ? 'Except' : 'Not in your files'}: ${missing}`
                  : unlinkedNotes[coverage]}
              </p>
            )}
          </div>
        </div>
      )}
      <p className="leading-7 whitespace-pre-wrap wrap-anywhere text-heading">
        {answerParts(answer).map(({ text, math, numbers }, index) => {
          if (math) return <Formula key={index} tex={text} block={math === 'block'} answer={answer} />;
          const passages = cited.filter(({ number }) => numbers.includes(number));
          if (!passages.length) return text;
          return passages.map((passage) => (
            <a key={`${index}/${passage.number}`} href={link(passage)} className="text-accent hover:underline">
              [{passage.number}]
            </a>
          ));
        })}
      </p>
      {cited.length > 0 && (
        <ul className="grid gap-1 text-xs">
          {citedFiles.map(([file, ...others]) => (
            <li key={file.id} className="flex flex-wrap gap-x-2 gap-y-0.5">
              <span className="min-w-0 wrap-anywhere">{filePath(file)}</span>
              {[file, ...others].map((passage) => (
                <a key={passage.number} href={link(passage)} className="hover:text-heading hover:underline">
                  {`[${passage.number}] ${placeLabel(passage.mime, passage.page)}`.trim()}
                </a>
              ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Formula({ tex, block, answer }: { tex: string; block: boolean; answer: string }) {
  const html = formulaHtml(tex, block, answer);
  return (
    <span
      className={block ? 'block overflow-x-auto overflow-y-hidden' : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

async function askQuestion(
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
