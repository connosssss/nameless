import { api, errorText } from './api';
import { apiFetch } from './auth';
import { filesToRead, needsLinks, type CourseMap } from './concepts';
import { prepareMeanings } from './meanings';

const maxWaits = 5;

class LimitReached extends Error {}

export function loadMap(courseId: string) {
  return api<CourseMap>(`/api/courses/${courseId}/map`);
}

export async function makeMap(
  courseId: string,
  map: CourseMap,
  signal: AbortSignal,
  onMap: (map: CourseMap) => void,
  onProgress: (text: string) => void,
) {
  const problems: string[] = [];
  let latest = map;

  async function run(path: string, doing: string, name: string) {
    onProgress(doing);
    try {
      await post(path, signal, (seconds) =>
        onProgress(`${doing}. The LLM is busy, trying again in ${seconds} seconds`),
      );
    } catch (e) {
      if (signal.aborted || e instanceof LimitReached) throw e;
      problems.push(`${name}: ${errorText(e)}`);
    }
    latest = await loadMap(courseId);
    signal.throwIfAborted();
    onMap(latest);
  }

  const files = filesToRead(map);
  for (const [index, { id, title }] of files.entries()) {
    const doing = `Reading ${title}… ${index + 1} of ${files.length} files`;
    await run(`/api/sources/${id}/concepts`, doing, title);
  }
  if (needsLinks(latest)) {
    onProgress('Connecting the files…');
    await prepareMeanings(courseId);
    signal.throwIfAborted();
    await run(`/api/courses/${courseId}/links`, 'Connecting the files…', 'Connecting the files');
  }
  return problems;
}

async function post(path: string, signal: AbortSignal, onWait: (seconds: number) => void) {
  for (let waits = 0; ; waits++) {
    const response = await apiFetch(path, { method: 'POST' });
    signal.throwIfAborted();
    if (response.ok) return;

    const seconds = Number(response.headers.get('Retry-After'));
    if (response.status !== 429 || !seconds || waits === maxWaits) {
      const { error } = await response.json().catch(() => ({}));
      const message = error || `The API answered ${response.status}`;
      throw response.status === 429 ? new LimitReached(message) : new Error(message);
    }
    onWait(seconds);
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    signal.throwIfAborted();
  }
}
