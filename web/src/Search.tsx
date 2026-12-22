import { useEffect, useState } from 'react';
import { api, errorText } from './api';
import { placeLabel } from './files';
import { ErrorMessage, Field } from './ui';

type Result = {
  id: string;
  title: string;
  mime: string;
  page: number;
  ord: number;
  heading: string | null;
  snippet: string;
};

const typingPause = 150;

export function Search({ courseId }: { courseId: string }) {
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState<{ q: string; results: Result[]; error?: string }>();
  const q = typed.trim();

  useEffect(() => {
    if (!q) return;
    let ignore = false;
    const timer = setTimeout(() => {
      api<Result[]>(`/api/courses/${courseId}/search?q=${encodeURIComponent(q)}`).then(
        (results) => !ignore && setFound({ q, results }),
        (e) => !ignore && setFound({ q, results: [], error: errorText(e) }),
      );
    }, typingPause);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [courseId, q]);

  return (
    <search className="grid gap-2">
      <Field
        label="Search your files"
        type="search"
        maxLength={200}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      {q && found?.error && <ErrorMessage>{found.error}</ErrorMessage>}
      {q && found && !found.error && (
        <ul className="grid gap-2">
          {found.results.map((result) => (
            <li key={`${result.id}/${result.page}/${result.ord}`}>
              <a
                href={`#/courses/${courseId}/files/${result.id}/${result.page}/${result.ord}`}
                className="block rounded-md border border-line px-3 py-2.5 hover:border-body"
              >
                <span className="block wrap-anywhere text-heading">{result.title}</span>
                <span className="block wrap-anywhere text-sm">
                  {[placeLabel(result.mime, result.page), result.heading].filter(Boolean).join(' · ')}
                </span>
                <Snippet text={result.snippet} />
              </a>
            </li>
          ))}
          {found.q === q && !found.results.length && <li>Nothing found.</li>}
        </ul>
      )}
    </search>
  );
}

function Snippet({ text }: { text: string }) {
  const [start, ...marked] = text.replace(/^\\*#{1,6} /gm, '').split('\x02');
  return (
    <span className="block wrap-anywhere text-sm">
      {start}
      {marked.map((part, index) => {
        const [match, rest] = part.split('\x03');
        return (
          <span key={index}>
            <mark className="bg-transparent font-medium text-heading underline">{match}</mark>
            {rest}
          </span>
        );
      })}
    </span>
  );
}
