import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, errorText } from './api';
import { Artifacts, type Artifact } from './Artifacts';
import { ArtifactTools } from './ArtifactTools';
import { Conversations, type Conversation } from './Conversations';
import { CourseSettings, type Side } from './CourseSettings';
import { Sources, type Source } from './Sources';
import type { Found } from './SourceText';
import { ErrorMessage, IconButton, IconLink } from './ui';

const Ask = lazy(() => import('./Ask'));
const Note = lazy(() => import('./Note'));
const SourceText = lazy(() => import('./SourceText'));

export type Course = { id: string; name: string; code: string | null; term: string | null };

export type CourseView = {
  conversationId?: string;
  sourceId?: string;
  found?: Found;
  noteId?: string;
  isSettings?: boolean;
};

const sideKey = 'filesSide';

export function CoursePage({
  course,
  view: { conversationId, sourceId, found, noteId, isSettings = false },
  onRenamed,
  onDeleted,
}: {
  course: Course;
  view: CourseView;
  onRenamed: (course: Course) => void;
  onDeleted: () => void;
}) {
  const base = `#/courses/${course.id}`;
  const sources = useList<Source>(`/api/courses/${course.id}/sources`);
  const conversations = useList<Conversation>(`/api/courses/${course.id}/conversations`);
  const artifacts = useList<Artifact>(`/api/courses/${course.id}/artifacts`);
  const [chatId, setChatId] = useState(conversationId);
  const [filesSide, setFilesSide] = useState<Side>(() =>
    localStorage.getItem(sideKey) === 'right' ? 'right' : 'left',
  );
  const [openPane, setOpenPane] = useState<'files' | 'chats'>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (conversationId && conversationId !== chatId) setChatId(conversationId);
  const isHome = !conversationId && !sourceId && !noteId && !isSettings;
  const chatHref = chatId ? `${base}/ask/${chatId}` : base;

  useEffect(() => {
    if (isHome) window.location.replace(`${base}/ask/${crypto.randomUUID()}`);
  }, [base, isHome]);

  useEffect(() => {
    const close = () => setOpenPane(undefined);
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('hashchange', close);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('hashchange', close);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  function moveFiles(side: Side) {
    localStorage.setItem(sideKey, side);
    setFilesSide(side);
  }

  async function rename() {
    const name = window.prompt('New name', course.name);
    if (name === null) return;
    setBusy(true);
    setError('');

    try {
      onRenamed(await api<Course>(`/api/courses/${course.id}`, 'PATCH', { name }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${course.name} with all of its files, chats and artifacts? This can't be undone.`)) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/courses/${course.id}`, 'DELETE');
      onDeleted();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  function chatDeleted(id: string) {
    if (id !== chatId) return;
    setChatId(undefined);
    if (conversationId) window.location.replace(base);
  }

  const chatsSide = filesSide === 'left' ? 'right' : 'left';
  const toggle = (pane: 'files' | 'chats') => (
    <div key={pane} className="lg:hidden">
      <IconButton
        icon={pane}
        label={pane === 'files' ? 'Files' : 'Chats and artifacts'}
        aria-expanded={openPane === pane}
        onClick={() => setOpenPane(openPane === pane ? undefined : pane)}
      />
    </div>
  );

  const files = (
    <Pane label="Files" side={filesSide} isOpen={openPane === 'files'}>
      <div className="h-full overflow-y-auto px-2 pb-6">
        <Sources
          courseId={course.id}
          sources={sources.items}
          loadError={sources.error}
          openId={sourceId}
          onChanged={sources.refresh}
          onDeleted={(id) => {
            if (id === sourceId) window.location.replace(chatHref);
          }}
        />
      </div>
    </Pane>
  );

  const chats = (
    <Pane label="Chats and artifacts" side={chatsSide} isOpen={openPane === 'chats'}>
      <div className="flex h-full flex-col">
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[repeat(2,minmax(0,max-content))] content-start gap-4 px-2 pb-2">
          <Conversations
            courseId={course.id}
            conversations={conversations.items}
            loadError={conversations.error}
            openId={conversationId}
            onChanged={conversations.refresh}
            onDeleted={chatDeleted}
          />
          <Artifacts
            courseId={course.id}
            artifacts={artifacts.items}
            loadError={artifacts.error}
            openId={noteId}
            onChanged={artifacts.refresh}
            onDeleted={(id) => {
              if (id === noteId) window.location.replace(chatHref);
            }}
          />
        </div>
        <ArtifactTools courseId={course.id} onMade={artifacts.refresh} />
      </div>
    </Pane>
  );

  const center = (
    <main
      className="relative min-w-0 flex-1 overflow-hidden border-t border-line bg-page lg:rounded-t-xl lg:border-x"
    >
      <Suspense fallback={<p className="p-6">Loading…</p>}>
        {chatId && (
          <div className="h-full" hidden={!conversationId}>
            <Ask
              key={chatId}
              courseId={course.id}
              conversationId={chatId}
              onSaved={conversations.refresh}
              onNoted={artifacts.refresh}
            />
          </div>
        )}
        {sourceId && (
          <Sheet key={sourceId} closeHref={chatHref}>
            <SourceText
              sourceId={sourceId}
              title={sources.items?.find(({ id }) => id === sourceId)?.title}
              found={found}
              onSaved={sources.refresh}
            />
          </Sheet>
        )}
        {noteId && (
          <Sheet key={noteId} closeHref={chatHref}>
            <Note courseId={course.id} noteId={noteId} />
          </Sheet>
        )}
        {isSettings && (
          <Sheet key="settings" closeHref={chatHref}>
            <CourseSettings
              filesSide={filesSide}
              onFilesSide={moveFiles}
              busy={busy}
              error={error}
              onRename={rename}
              onDelete={remove}
            />
          </Sheet>
        )}
      </Suspense>
    </main>
  );

  const details = [course.code, course.term].filter(Boolean).join(', ');
  const toggles = filesSide === 'left' ? [toggle('files'), toggle('chats')] : [toggle('chats'), toggle('files')];

  return (
    <div className="flex h-dvh flex-col bg-pane">
      <header className="flex h-13 shrink-0 items-center gap-1 px-2">
        <IconLink icon="back" label="All courses" href="#" />
        {toggles[0]}
        <h1
          className="min-w-0 truncate px-1 font-medium text-heading"
          title={course.name}
          onDoubleClick={rename}
        >
          {course.name}
        </h1>
        {details && <span className="truncate text-sm max-sm:hidden">{details}</span>}
        <nav aria-label="Course" className="ml-auto flex shrink-0 items-center gap-1">
          <IconLink
            icon="settings"
            label="Settings"
            href={isSettings ? chatHref : `${base}/settings`}
            aria-current={isSettings ? 'page' : undefined}
          />
          {toggles[1]}
        </nav>
      </header>
      {error && !isSettings && (
        <div className="px-4 pb-2">
          <ErrorMessage>{error}</ErrorMessage>
        </div>
      )}
      <div className={`flex min-h-0 flex-1 ${filesSide === 'right' ? 'flex-row-reverse' : ''}`}>
        {openPane && (
          <div
            className="fixed inset-0 z-10 bg-black/40 lg:hidden"
            onClick={() => setOpenPane(undefined)}
          />
        )}
        {files}
        {center}
        {chats}
      </div>
    </div>
  );
}

function Pane({
  label,
  side,
  isOpen,
  children,
}: {
  label: string;
  side: Side;
  isOpen: boolean;
  children: ReactNode;
}) {
  return (
    <aside
      aria-label={label}
      className={`w-72 shrink-0 bg-pane text-sm max-lg:fixed max-lg:inset-y-0 max-lg:z-20 max-lg:w-80 max-lg:max-w-[85vw] max-lg:pt-3 ${
        side === 'left' ? 'max-lg:left-0' : 'max-lg:right-0'
      } ${isOpen ? '' : 'max-lg:hidden'}`}
    >
      {children}
    </aside>
  );
}

function Sheet({ closeHref, children }: { closeHref: string; children: ReactNode }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="sticky top-0 z-1 flex h-0 justify-end">
        <div className="m-3 size-9 rounded-md bg-page">
          <IconLink icon="close" label="Back to the chat" href={closeHref} />
        </div>
      </div>
      <div className="mx-auto grid max-w-2xl gap-4 px-6 pt-14 pb-16 lg:pt-10">{children}</div>
    </div>
  );
}

function useList<T>(path: string) {
  const [items, setItems] = useState<T[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    api<T[]>(path).then(
      (items) => !ignore && setItems(items),
      (e) => !ignore && setError(errorText(e)),
    );

    return () => {
      ignore = true;
    };
  }, [path]);

  const refresh = useCallback(async () => {
    setItems(await api<T[]>(path));
    setError('');
  }, [path]);

  return { items, error, refresh };
}
