import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useEffect, useState, type FormEvent } from 'react';
import {
  answerParts,
  askQuestion,
  checkedStatus,
  citedPassages,
  readStatus,
  type Message,
  type Passage,
} from './answers';
import { api, errorText } from './api';
import { placeLabel } from './files';
import { Button, Card, ErrorMessage, Field, TextLink, Title } from './ui';

const coverageLabels = {
  full: 'Fully covered in files',
  partial: 'Partially covered in files',
  none: 'Not covered in files',
};

const unlinkedNotes = {
  partial: 'Some of this answer has no link to your files.',
  none: 'This answer has no links to your files.',
};

export default function Ask({ courseId, conversationId }: { courseId: string; conversationId: string }) {
  const path = `/api/courses/${courseId}/conversations/${conversationId}`;
  const [messages, setMessages] = useState<Message[]>();
  const [reply, setReply] = useState<Message>();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    api<Message[]>(path).then(
      (messages) => !ignore && setMessages(messages),
      (e) => !ignore && setError(errorText(e)),
    );

    return () => {
      ignore = true;
    };
  }, [path]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = typed.trim();
    if (!question) return;
    setBusy(true);
    setError('');
    setReply({ question, answer: '', passages: [] });

    try {
      const message = await askQuestion(courseId, conversationId, question, setReply);
      setMessages((messages) => [...(messages ?? []), message]);
      setReply(undefined);
      setTyped('');
      await api(path, 'POST', message).catch((e) => {
        throw new Error(`This answer wasn't saved. ${errorText(e)}`);
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card wide>
      <TextLink href={`#/courses/${courseId}`}>Back to the course</TextLink>
      <Title>Ask</Title>
      {!messages && !error && <p>Loading…</p>}
      {messages?.map((message, index) => (
        <Exchange key={index} courseId={courseId} message={message} />
      ))}
      {reply && <Exchange courseId={courseId} message={reply} writing />}
      {busy && !reply?.answer && <p role="status">Thinking…</p>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {messages && (
        <form className="grid gap-4" onSubmit={submit}>
          <Field
            label="Question"
            maxLength={2000}
            required
            disabled={busy}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button type="submit" disabled={busy}>Ask</Button>
        </form>
      )}
    </Card>
  );
}

type ExchangeProps = { courseId: string; message: Message; writing?: boolean };

function Exchange({ courseId, message, writing = false }: ExchangeProps) {
  const cited = citedPassages(message);
  const status = writing ? readStatus(message.answer) : checkedStatus(message);
  const { coverage, missing, text: answer } = status;
  const link = ({ id, page, ord }: Passage) => `#/courses/${courseId}/files/${id}/${page}/${ord}`;

  return (
    <section className="grid gap-3 border-t border-line pt-4">
      <p className="wrap-anywhere">{message.question}</p>
      {coverage && (
        <div className="rounded-md border border-line px-3 py-2 text-sm wrap-anywhere">
          <p className="font-medium text-heading">{coverageLabels[coverage]}</p>
          {coverage !== 'full' && (missing || !writing) && (
            <p>{missing ? `Not in your files: ${missing}` : unlinkedNotes[coverage]}</p>
          )}
        </div>
      )}
      <p className="whitespace-pre-wrap wrap-anywhere text-heading">
        {answerParts(answer).map(({ text, math, numbers }, index) => {
          if (math) return <Formula key={index} tex={text} block={math === 'block'} />;
          const passages = cited.filter(({ number }) => numbers.includes(number));
          if (!passages.length) return text;
          return passages.map((passage) => (
            <a key={`${index}/${passage.number}`} href={link(passage)} className="underline">
              [{passage.number}]
            </a>
          ));
        })}
      </p>
      {cited.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {cited.map((passage) => (
            <li key={passage.number}>
              <a href={link(passage)} className="wrap-anywhere underline hover:text-heading">
                {[`[${passage.number}] ${passage.title}`, placeLabel(passage.mime, passage.page)]
                  .filter(Boolean)
                  .join(' · ')}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Formula({ tex, block }: { tex: string; block: boolean }) {
  const html = katex.renderToString(tex, { displayMode: block, throwOnError: false });
  return (
    <span
      className={block ? 'block overflow-x-auto overflow-y-hidden' : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
