import { apiFetch } from './auth';

const maxWaits = 5;
const running = new Map<string, Promise<boolean>>();

export function prepareMeanings(courseId: string) {
  let run = running.get(courseId);
  if (!run) {
    run = prepare(courseId)
      .catch(() => false)
      .finally(() => running.delete(courseId));
    running.set(courseId, run);
  }
  return run;
}

async function prepare(courseId: string) {
  let left = Infinity;
  for (let waits = 0; waits < maxWaits; ) {
    const response = await apiFetch(`/api/courses/${courseId}/embed`, { method: 'POST' });
    const seconds = Number(response.headers.get('Retry-After'));
    if (response.status === 429 && seconds) {
      waits++;
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      continue;
    }
    if (!response.ok) return false;

    const reply: { left: number } = await response.json();
    if (!reply.left) return true;
    waits = reply.left < left ? 0 : waits + 1;
    left = reply.left;
  }
  return false;
}
