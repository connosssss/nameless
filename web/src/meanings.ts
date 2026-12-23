import { apiFetch } from './auth';

const maxWaits = 5;
const running = new Set<string>();

export async function prepareMeanings(courseId: string) {
  if (running.has(courseId)) return;
  running.add(courseId);

  try {
    let left = Infinity;
    for (let waits = 0; waits < maxWaits; ) {
      const response = await apiFetch(`/api/courses/${courseId}/embed`, { method: 'POST' });
      const seconds = Number(response.headers.get('Retry-After'));
      if (response.status === 429 && seconds) {
        waits++;
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
        continue;
      }
      if (!response.ok) return;

      const reply: { left: number } = await response.json();
      if (!reply.left || reply.left >= left) return;
      left = reply.left;
      waits = 0;
    }
  } catch (e) {
    console.warn('Search by meaning is not ready yet', e);
  } finally {
    running.delete(courseId);
  }
}
