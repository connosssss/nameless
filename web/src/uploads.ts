import { useEffect, useRef, useState } from 'react';
import { api, errorText } from './api';
import { fileMime, fileTitle } from './files';

const maxBytes = 100 * 1024 * 1024;

export function useUploads(courseId: string, onChanged: () => Promise<void>) {
  const [errors, setErrors] = useState<string[]>([]);
  const [progress, setProgress] = useState('');
  const [queued, setQueued] = useState(0);
  const [waiting, setWaiting] = useState<string[]>([]);
  const left = useRef<AbortController>(undefined);
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    const stop = new AbortController();
    left.current = stop;
    return () => stop.abort();
  }, []);

  function add(files: File[], folder: string) {
    if (!files.length) return;
    const { signal } = left.current!;
    if (!progress) setErrors([]);
    setQueued((count) => count + files.length);
    queue.current = queue.current.then(async () => {
      if (signal.aborted) return;
      setQueued((count) => count - files.length);
      await run(files, folder, signal);
    });
  }

  async function run(files: File[], folder: string, signal: AbortSignal) {
    const isOne = files.length === 1;
    const failed = (name: string, e: unknown) =>
      setErrors((errors) => [...errors, `${name}: ${errorText(e)}`]);
    const show = (index: number, count: number, name: string, text: string) =>
      setProgress(isOne ? `${name}: ${text}` : `${index + 1} of ${count}, ${name}: ${text}`);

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
    setWaiting(added.map(({ id }) => id));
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
      setWaiting(added.slice(index + 1).map(({ id }) => id));
    }
    setProgress('');
  }

  const status = [progress, queued > 0 && `(${queued} more after this)`].filter(Boolean).join(' ');
  return { add, errors, status, waiting };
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
      folder: folder || undefined,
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
