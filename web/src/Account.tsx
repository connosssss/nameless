import { useEffect, useState } from 'react';
import { apiFetch, authClient } from './auth';
import { Button, Card, ErrorMessage, TextLink, Title } from './ui';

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
    <Card>
      <TextLink href="#">All courses</TextLink>
      <Title>Signed In</Title>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {!user && !error && <p>Checking with the API…</p>}
      {user && (
        <>
          <dl className="grid gap-3">
            <Detail label="Name" value={user.name} />
            <Detail label="Email" value={user.email} />
            <Detail label="Email verified" value={user.emailVerified ? 'Yes' : 'No'} />
          </dl>
        </>
      )}
      <Button onClick={() => authClient.signOut()}>Sign out</Button>
    </Card>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="wrap-anywhere text-heading">{value}</dd>
    </div>
  )
}
