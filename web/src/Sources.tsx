import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorText } from './api';
import { accept, fileMime, fileTitle } from './files';
import { prepareMeanings } from './meanings';
import { Search } from './Search';
import { Button, ErrorMessage, Field, Select, Title } from './ui';

type Source = {
  id: string;
  kind: string;
  title: string;
  bytes: number;
  status: 'uploading' | 'processing' | 'ready' | 'failed';
  error: string | null;
  withoutMeaning: number;
};

const kinds: Record<string, string> = {
  general: 'General',
  reading: 'Reading or slides',
  notes: 'Notes',
  exam_example: 'Example exam',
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

  return (
    <>
      {sources.length > 0 && (
        <>
          <Search courseId={courseId} />
          <Title>Files</Title>
          <ul className="grid gap-2">
            {sources.map((source) => (
              <SourceItem
                key={source.id}
                courseId={courseId}
                source={source}
                meaningFailed={meaningFailed}
                isWaiting={waiting.includes(source.id)}
                onChanged={refresh}
              />
            ))}
          </ul>
        </>
      )}
      <Title>Add Files</Title>
      <UploadForm courseId={courseId} onChanged={refresh} onWaiting={setWaiting} />
    </>
  );
}

function SourceItem({
  courseId,
  source,
  meaningFailed,
  isWaiting,
  onChanged,
}: {
  courseId: string;
  source: Source;
  meaningFailed: boolean;
  isWaiting: boolean;
  onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState(source.kind);

  async function changeKind(next: string) {
    setKind(next);
    setBusy(true);
    setError('');

    try {
      await api(`/api/sources/${source.id}`, 'PATCH', { kind: next });
    } catch (e) {
      setKind(kind);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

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

  async function rename() {
    const title = window.prompt('New name', source.title);
    if (title === null) return;
    setBusy(true);
    setError('');

    try {
      await api(`/api/sources/${source.id}`, 'PATCH', { title });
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
      <Select
        label="Type (optional)"
        value={kind}
        disabled={busy}
        onChange={(e) => void changeKind(e.target.value)}
      >
        {Object.entries(kinds).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </Select>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex gap-2">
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
        <Button variant="secondary" disabled={busy} onClick={remove}>Delete</Button>
      </div>
    </li>
  );
}

function UploadForm({
  courseId,
  onChanged,
  onWaiting,
}: {
  courseId: string;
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
    const files = new FormData(form).getAll('file') as File[];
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
        const id = await addFile(courseId, file, (text) => show(index, files.length, file.name, text));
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
      {errors.map((error, index) => <ErrorMessage key={index}>{error}</ErrorMessage>)}
      <p role="status" className="wrap-anywhere empty:hidden">{progress}</p>
      <Button type="submit" disabled={progress !== ''}>Add files</Button>
    </form>
  );
}

async function addFile(courseId: string, file: File, onProgress: (text: string) => void) {
  onProgress('Checking the file…');
  const mime = fileMime(file.name);
  if (file.size > maxBytes) throw new Error('Files can be up to 100 MB');

  const { id, uploadUrl } = await api<{ id: string; uploadUrl: string }>(
    `/api/courses/${courseId}/sources`,
    'POST',
    {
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
