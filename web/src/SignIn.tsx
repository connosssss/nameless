import { useState, type FormEvent } from 'react';
import { authClient } from './auth';
import { Button, ErrorMessage, Field, Page, Title } from './ui';

export function SignIn() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<{ error: { message?: string } | null }>) {
    setBusy(true);
    setError('');
    
    try {
      const { error } = await action();
      if (error) setError(error.message || 'Something went wrong');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email'));
    const password = String(form.get('password'));
    void run(() => isSignUp ? authClient.signUp.email({ name: String(form.get('name')), email, password }) : authClient.signIn.email({ email, password }));
  }

  return (
    <Page>
      <div className="mx-auto grid w-full max-w-sm gap-4 sm:pt-[8vh]">
        <Title>{isSignUp ? 'Create account' : 'Sign in'}</Title>
        <form className="grid gap-4" onSubmit={submit}>
          {isSignUp && <Field label="Name" name="name" autoComplete="name" required />}
          <Field label="Email" name="email" type="email" required />
        
          <Field
            label="Password"
            name="password"
            type="password"
            minLength={isSignUp ? 8 : undefined}
            required
          />
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button type="submit" disabled={busy}>
            {isSignUp ? 'Create account' : 'Sign in'}
          </Button>
        </form>
      
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            run(() =>
              authClient.signIn.social({
                provider: 'google',
                callbackURL: window.location.origin,
              }),
            )
          }
        >
          Continue with Google
        </Button>
      
        <Button
          variant="link"
          onClick={() => {
            setIsSignUp(!isSignUp)
            setError('')
          }}
        >
        
          {isSignUp ? 'Sign in' : 'Create an account'}
        </Button>
      </div>
    </Page>
  )
}
