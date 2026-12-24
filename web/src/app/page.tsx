'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { DEMO_MATCH } from '@/lib/config';

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email and password do not match.',
  email_taken: 'That email already has an account. Try signing in.',
  invalid_input: 'Check the details. Passwords need 8 or more characters.',
  network: 'We can’t reach the server. Check your connection and try again.',
};

export default function SignIn() {
  const { signIn, signUp, user, ready } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (ready && user) router.replace('/matches'); }, [ready, user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = mode === 'in' ? await signIn(email, password) : await signUp(email, password, name);
    setBusy(false);
    if (err) setError(MESSAGES[err] ?? 'Something went wrong. Try again.');
    else router.push('/matches');
  }

  return (
    <main className={`signin${mode === 'up' ? ' up' : ''}`}>
      <Image className="signin-ground" src="/img/ground.webp" alt="" width={690} height={849} priority />
      <div className="signin-veil" />
      <Image className="signin-ball" src="/img/ball.webp" alt="Red leather cricket ball" width={300} height={300} priority />
      <div className="signin-brand">Krikbuzz Live</div>
      <h1 className="signin-title">Every ball,<br />as it lands</h1>
      <form className="signin-form glass" onSubmit={submit} aria-busy={busy}>
        {mode === 'up' && (
          <div className="field">
            <label htmlFor="name">Name</label>
            <input id="name" autoComplete="nickname" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <div className="field">
          <label htmlFor="em">Email</label>
          <input id="em" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div className="field">
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={mode === 'up' ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-orange" disabled={busy} style={{ marginTop: 6 }}>
          {busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        <div className="signin-links">
          <Link href={`/match/${DEMO_MATCH}`} className="link-btn">Just watch the match</Link>
          <button type="button" className="link-btn" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null); }}>
            {mode === 'in' ? 'Create account' : 'I have an account'}
          </button>
        </div>
      </form>
    </main>
  );
}
