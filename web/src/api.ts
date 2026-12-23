import { apiFetch } from './auth';

export async function request(path: string, method = 'GET', body?: unknown) {
  
  const response = await apiFetch(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error || `The API answered ${response.status}`);
  }

  return response;
}

export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await request(path, method, body);
  return response.status === 204 ? (undefined as T) : response.json();
}

export function errorText(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong';
}
