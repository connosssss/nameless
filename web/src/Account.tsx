import { useEffect, useState } from 'react';
import { apiFetch, authClient } from './auth';
import { Button, ErrorMessage, Page, Title } from './ui';

type ApiUser = { id: string; email: string; name: string; emailVerified: boolean };

export function Account() {
  const [user, setUser] = useState<ApiUser>();
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const response = await apiFetch('/api/me');
        if (!response.ok) throw new Error(`The API answered ${response.status}`);
        const user: ApiUser = await response.json();
        if (!ignore) setUser(user);
      } catch (e) {
        if (!ignore) setError(e instanceof Error ? e.message : 'Could not reach the API')
      }
    }
    
    void load()
    
    return () => {
      ignore = true;
    }
  }, [])

  return (
    <Page back={{ label: 'All courses', href: '#' }}>
      <Title>Account</Title>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {!user && !error && <p>Checking with the API…</p>}
      {user && (
        <dl className="mt-2 grid gap-4">
          <Detail label="Name" value={user.name} />
          <Detail label="Email" value={user.email} />
          <Detail label="Email verified" value={user.emailVerified ? 'Yes' : 'No'} />
        </dl>
      )}
      <div className="mt-4 justify-self-start">
        <Button variant="secondary" onClick={() => authClient.signOut()}>Sign out</Button>
      </div>
    </Page>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm">{label}</dt>
      <dd className="wrap-anywhere text-heading">{value}</dd>
    </div>
  )
}
