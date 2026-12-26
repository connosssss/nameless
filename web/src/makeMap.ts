import { useSyncExternalStore } from 'react';
import { api, errorText } from './api';
import { apiFetch } from './auth';
import { filesToRead, needsLinks, type CourseMap } from './concepts';
import { prepareMeanings } from './meanings';

type Making = { progress: string; problems: string[]; madeId?: string };

const maxWaits = 5;
const idle: Making = { progress: '', problems: [] };
const making = new Map<string, Making>();
const listeners = new Set<() => void>();

class LimitReached extends Error {}

export function useMaking(courseId: string) {
  return useSyncExternalStore(subscribe, () => making.get(courseId) ?? idle);
}

export function clearProblems(courseId: string) {
  change(courseId, { problems: [] });
}

export function finishMap(courseId: string, madeId: string) {
  if (making.get(courseId)?.madeId === madeId) change(courseId, { progress: '', madeId: undefined });
}

export async function makeMap(courseId: string) {
  if (making.get(courseId)?.progress) return;
  const problems: string[] = [];
  const onProgress = (progress: string) => change(courseId, { progress });
  change(courseId, { progress: 'Starting…', problems: [] });

  let madeId: string | undefined;
  try {
    madeId = await saveMap(courseId, problems, onProgress);
  } catch (e) {
    problems.push(errorText(e));
  }
  change(courseId, madeId ? { problems, madeId } : { problems, progress: '' });
}

async function saveMap(courseId: string, problems: string[], onProgress: (text: string) => void) {
  const load = () => api<CourseMap>(`/api/courses/${courseId}/map`);
  let map = await load();
  if (!map.files.some(({ ready }) => ready)) {
    throw new Error('There are no files to map yet. Add one and let it finish reading first');
  }

  async function run(path: string, doing: string, name: string) {
    onProgress(doing);
    try {
      await post(path, (seconds) =>
        onProgress(`${doing}. The LLM is busy, trying again in ${seconds} seconds`),
      );
    } catch (e) {
      if (e instanceof LimitReached) throw e;
      problems.push(`${name}: ${errorText(e)}`);
    }
  }

  try {
    const files = filesToRead(map);
    for (const [index, { id, title }] of files.entries()) {
      const doing = `Reading ${title}… ${index + 1} of ${files.length} files`;
      await run(`/api/sources/${id}/concepts`, doing, title);
    }
    if (files.length) map = await load();
    if (needsLinks(map)) {
      onProgress('Connecting the files…');
      await prepareMeanings(courseId);
      await run(`/api/courses/${courseId}/links`, 'Connecting the files…', 'Connecting the files');
    }
  } catch (e) {
    if (!(e instanceof LimitReached)) throw e;
    problems.push(e.message);
    map = await load();
  }

  if (!map.files.some(({ concepts }) => concepts?.length)) {
    if (problems.length) return;
    throw new Error('No concepts were found in these files');
  }
  onProgress('Saving the map…');
  const { id } = await api<{ id: string }>(`/api/courses/${courseId}/map`, 'POST');
  return id;
}

async function post(path: string, onWait: (seconds: number) => void) {
  for (let waits = 0; ; waits++) {
    const response = await apiFetch(path, { method: 'POST' });
    if (response.ok) return;

    const seconds = Number(response.headers.get('Retry-After'));
    if (response.status !== 429 || !seconds || waits === maxWaits) {
      const { error } = await response.json().catch(() => ({}));
      const message = error || `The API answered ${response.status}`;
      throw response.status === 429 ? new LimitReached(message) : new Error(message);
    }
    onWait(seconds);
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }
}

function change(courseId: string, changes: Partial<Making>) {
  making.set(courseId, { ...(making.get(courseId) ?? idle), ...changes });
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
