import { useEffect, useState } from 'react';
import { api, errorText } from './api';
import { filePath, placeLabel } from './files';
import { ErrorMessage } from './ui';

type Result = {
  id: string;
  folder: string;
  title: string;
  mime: string;
  page: number;
  ord: number;
  heading: string | null;
  snippet: string;
};

const typingPause = 150;
const meaningPause = 450;

export function Search({
  courseId,
  typed,
  onTyped,
}: {
  courseId: string;
  typed: string;
  onTyped: (typed: string) => void;
}) {
  const [found, setFound] = useState<{
    q: string;
    results: Result[];
    searching?: boolean;
    error?: string;
  }>();
  const q = typed.trim();

  useEffect(() => {
    if (!q) return;
    let ignore = false;
    const search = async (pause: number, meaning: boolean) => {
      await new Promise((resolve) => setTimeout(resolve, pause));
      if (ignore) return;
      const results = await api<Result[]>(
        `/api/courses/${courseId}/search?q=${encodeURIComponent(q)}&meaning=${meaning}`,
      );
      if (!ignore) setFound({ q, results, searching: !meaning });
    };
    search(typingPause, false)
      .then(() => search(meaningPause, true))
      .catch((e) => !ignore && setFound({ q, results: [], error: errorText(e) }));

    return () => {
      ignore = true;
    };
  }, [courseId, q]);

  return (
    <search className="grid gap-2">
      <input
        aria-label="Search your files"
        placeholder="Search your files"
        className="mx-1 min-w-0 rounded-md border border-line bg-page px-2.5 py-1.5 text-heading placeholder:text-body"
        type="search"
        maxLength={200}
        value={typed}
        onChange={(e) => onTyped(e.target.value)}
      />
      {q && !found && <p className="px-2">Searching…</p>}
      {q && found?.error && <ErrorMessage>{found.error}</ErrorMessage>}
      {q && found && !found.error && (
        <ul className="grid gap-1">
          {found.results.map((result) => (
            <li key={`${result.id}/${result.page}/${result.ord}`}>
              <a
                href={`#/courses/${courseId}/files/${result.id}/${result.page}/${result.ord}`}
                className="block rounded-md px-2 py-1.5 hover:bg-heading/5"
              >
                <span className="block wrap-anywhere text-heading">{filePath(result)}</span>
                <span className="block text-xs wrap-anywhere empty:hidden">
                  {[placeLabel(result.mime, result.page), result.heading].filter(Boolean).join(' · ')}
                </span>
                <Snippet text={result.snippet} />
              </a>
            </li>
          ))}
          {found.q === q && !found.results.length && (
            <li className="px-2">{found.searching ? 'Searching…' : 'Nothing found.'}</li>
          )}
        </ul>
      )}
    </search>
  );
}

function Snippet({ text }: { text: string }) {
  const [start, ...marked] = text.replace(/^\\*#{1,6} /gm, '').split('\x02');
  return (
    <span className="mt-1 line-clamp-4 text-xs wrap-anywhere">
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
