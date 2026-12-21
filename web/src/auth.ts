import { createAuthClient } from '@neon/auth'
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters'

export const authClient = createAuthClient(import.meta.env.VITE_NEON_AUTH_URL, {
  adapter: BetterAuthReactAdapter(),
});

export async function apiFetch(path: string, init: RequestInit = {}) {

  const { data } = await authClient.getSession();
  
  if (!data) throw new Error('Not signed in');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${data.session.token}`);
  
  return fetch(path, { ...init, headers });
}
