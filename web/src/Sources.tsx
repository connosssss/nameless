import { useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { api, errorText } from './api';
import { accept, fileMime, fileTitle, folderTree, type Folder } from './files';
import { prepareMeanings } from './meanings';
import { Search } from './Search';
import { Button, ErrorMessage, Field, Title } from './ui';

type Source = {
  id: string;
  folder: string;
  title: string;
  bytes: number;
  status: 'uploading' | 'processing' | 'ready' | 'failed';
  error: string | null;
  withoutMeaning: number;
};

const maxBytes = 100 * 1024 * 1024;

export function Sources({ courseId }: { courseId: string }) {
  const [sources, setSources] = useState<Source[]>();
  const [error, setError] = useState('');
  const [meaningFailed, setMeaningFailed] = useState(false);
  const [waiting, setWaiting] = useState<string[]>([]);

  useEffect(() => {
    let ignore = false;
    api<Source[]>(`/api/courses/${courseId}/sources`).then(
      (sources) => !ignore && setSources(sources),
      (e) => !ignore && setError(errorText(e)),
    );

    return () => {
      ignore = true;
    };
  }, [courseId]);

  useEffect(() => {
    if (!sources?.some(needsMeaning)) return;
    let ignore = false;
    void prepareMeanings(courseId).then(async (done) => {
      if (ignore) return;
      setMeaningFailed(!done);
      const latest = done && (await api<Source[]>(`/api/courses/${courseId}/sources`).catch(() => null));
      if (latest && !ignore) setSources(latest);
    });

    return () => {
      ignore = true;
    };
  }, [courseId, sources]);

  async function refresh() {
    setSources(await api<Source[]>(`/api/courses/${courseId}/sources`));
  }

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!sources) return <p>Loading files…</p>;
  const folders = [...new Set(sources.map(({ folder }) => folder))].filter(Boolean).sort();

  return (
    <>
      {sources.length > 0 && (
        <>
          <Search courseId={courseId} />
          <Title>Files</Title>
          <FolderFiles
            folder={folderTree(sources)}
            item={(source) => (
              <SourceItem
                key={source.id}
                courseId={courseId}
                source={source}
                folders={folders}
                meaningFailed={meaningFailed}
                isWaiting={waiting.includes(source.id)}
                onChanged={refresh}
              />
            )}
          />
        </>
      )}
      <Title>Add Files</Title>
      <UploadForm courseId={courseId} folders={folders} onChanged={refresh} onWaiting={setWaiting} />
    </>
  );
}

function FolderFiles({
  folder: { folders, files },
  item,
}: {
  folder: Folder<Source>;
  item: (source: Source) => ReactNode;
}) {
  return (
    <ul className="grid gap-2">
      {folders.map((folder) => (
        <li key={folder.name}>
          <details open>
            <summary className="cursor-pointer py-1 wrap-anywhere text-heading">{folder.name}</summary>
            <div className="mt-1 border-l border-line pl-3">
              <FolderFiles folder={folder} item={item} />
            </div>
          </details>
        </li>
      ))}
      {files.map(item)}
    </ul>
  );
}

function FolderField({ folders, ...props }: ComponentProps<typeof Field> & { folders: string[] }) {
  const id = useId();
  return (
    <>
      <Field
        name="folder"
        list={id}
        maxLength={500}
        autoComplete="off"
        placeholder="Exams/2024"
        {...props}
      />
      <datalist id={id}>
        {folders.map((folder) => <option key={folder} value={folder} />)}
      </datalist>
    </>
  );
}

function SourceItem({
  courseId,
  source,
  folders,
  meaningFailed,
  isWaiting,
  onChanged,
}: {
  courseId: string;
  source: Source;
  folders: string[];
  meaningFailed: boolean;
  isWaiting: boolean;
  onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);

  async function open() {
    const tab = window.open('', '_blank');
    setError('');

    try {
      const { url } = await api<{ url: string }>(`/api/sources/${source.id}/file`);
      if (!tab) throw new Error('Allow pop-ups for this site to open files');
      tab.opener = null;
      tab.location.href = url;
    } catch (e) {
      tab?.close();
      setError(errorText(e));
    }
  }

  function rename() {
    const title = window.prompt('New name', source.title);
    if (title !== null) void change({ title });
  }

  function move(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change({ folder: new FormData(event.currentTarget).get('folder') as string });
  }

  async function change(changes: { title: string } | { folder: string }) {
    setBusy(true);
    setError('');

    try {
      await api(`/api/sources/${source.id}`, 'PATCH', changes);
      setMoving(false);
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${source.title}? This can't be undone.`)) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/sources/${source.id}`, 'DELETE');
      await onChanged();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-2 rounded-md border border-line px-3 py-2.5">
      <div>
        <span className="block wrap-anywhere text-heading">{source.title}</span>
        <span className="block">
          {formatSize(source.bytes)} ·{' '}
          {isWaiting ? 'Waiting to be read. Keep this page open' : statusText(source, meaningFailed)}
        </span>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
        {source.status !== 'uploading' && (
          <>
            <Button variant="secondary" onClick={open}>Open</Button>
            {!isWaiting && (
              <Button
                variant="secondary"
                onClick={() => (window.location.hash = `#/courses/${courseId}/files/${source.id}`)}
              >
                {source.status === 'ready' ? 'Text' : 'Finish'}
              </Button>
            )}
          </>
        )}
        <Button variant="secondary" disabled={busy} onClick={rename}>Rename</Button>
        <Button
          variant="secondary"
          disabled={busy}
          aria-expanded={moving}
          onClick={() => setMoving(!moving)}
        >
          Move
        </Button>
        <Button variant="secondary" disabled={busy} onClick={remove}>Delete</Button>
      </div>
      {moving && (
        <form className="grid gap-2" onSubmit={move}>
          <FolderField
            label={source.folder ? 'Move to (leave empty for no folder)' : 'Move to'}
            folders={folders.filter((folder) => folder !== source.folder)}
            required={!source.folder}
            autoFocus
          />
          <Button type="submit" disabled={busy}>Move file</Button>
        </form>
      )}
    </li>
  );
}

function UploadForm({
  courseId,
  folders,
  onChanged,
  onWaiting,
}: {
  courseId: string;
  folders: string[];
  onChanged: () => Promise<void>;
  onWaiting: (ids: string[]) => void;
}) {
  const [errors, setErrors] = useState<string[]>([]);
  const [progress, setProgress] = useState('');
  const left = useRef<AbortController>(undefined);

  useEffect(() => {
    const stop = new AbortController();
    left.current = stop;
    return () => stop.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const files = data.getAll('file') as File[];
    const folder = data.get('folder') as string;
    const { signal } = left.current!;
    const isOne = files.length === 1;
    const failed = (name: string, e: unknown) =>
      setErrors((errors) => [...errors, isOne ? errorText(e) : `${name}: ${errorText(e)}`]);
    const show = (index: number, count: number, name: string, text: string) =>
      setProgress(isOne ? text : `${index + 1} of ${count}, ${name}: ${text}`);
    setErrors([]);

    const added: { id: string; name: string }[] = [];
    for (const [index, file] of files.entries()) {
      try {
        const id = await addFile(courseId, folder, file, (text) => show(index, files.length, file.name, text));
        added.push({ id, name: file.name });
      } catch (e) {
        failed(file.name, e);
      }
    }
    if (signal.aborted) return;
    if (isOne && added.length) {
      window.location.hash = `#/courses/${courseId}/files/${added[0].id}`;
      return;
    }

    if (!isOne) form.reset();
    onWaiting(added.map(({ id }) => id));
    await onChanged().catch(() => {});
    for (const [index, { id, name }] of added.entries()) {
      try {
        const { readFile } = await import('./fileText');
        await readFile(id, signal, (text) => show(index, added.length, name, text));
      } catch (e) {
        if (signal.aborted) return;
        failed(name, e);
      }
      await onChanged().catch(() => {});
      onWaiting(added.slice(index + 1).map(({ id }) => id));
    }
    setProgress('');
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <Field label="Files" name="file" type="file" accept={accept} multiple required />
      <FolderField label="Folder (optional)" folders={folders} />
      {errors.map((error, index) => <ErrorMessage key={index}>{error}</ErrorMessage>)}
      <p role="status" className="wrap-anywhere empty:hidden">{progress}</p>
      <Button type="submit" disabled={progress !== ''}>Add files</Button>
    </form>
  );
}

async function addFile(
  courseId: string,
  folder: string,
  file: File,
  onProgress: (text: string) => void,
) {
  onProgress('Checking the file…');
  const mime = fileMime(file.name);
  if (file.size > maxBytes) throw new Error('Files can be up to 100 MB');

  const { id, uploadUrl } = await api<{ id: string; uploadUrl: string }>(
    `/api/courses/${courseId}/sources`,
    'POST',
    {
      folder: folder.trim() || undefined,
      title: fileTitle(file.name),
      mime,
      bytes: file.size,
      sha256: await hash(file),
    },
  );
  await upload(uploadUrl, file, mime, (percent) => onProgress(`Uploading… ${percent}%`));
  await api(`/api/sources/${id}/uploaded`, 'POST');
  return id;
}

async function hash(file: File) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function upload(url: string, file: File, mime: string, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error("The upload didn't finish. Choose the file again to retry"));

    request.upload.onprogress = (e) => onProgress(Math.floor((e.loaded / e.total) * 100));
    request.onload = () => (request.status === 200 ? resolve() : fail());
    request.onerror = fail;
    request.open('PUT', url);
    request.setRequestHeader('Content-Type', mime);
    request.send(file);
  });
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function needsMeaning({ status, withoutMeaning }: Source) {
  return status === 'ready' && withoutMeaning > 0;
}

function statusText(source: Source, meaningFailed: boolean) {
  const { status, error } = source;
  if (status === 'uploading') return 'Upload not finished, choose the file again';
  if (status === 'failed') return `${error} · Choose the file again to retry`;
  if (status !== 'ready') return 'Not finished, press Finish';
  if (!needsMeaning(source)) return 'Searchable';
  return meaningFailed
    ? "Searchable by words only. Search by meaning isn't ready, reload to try again"
    : 'Searchable by words. Getting search by meaning ready…';
}
