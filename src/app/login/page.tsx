'use client';
import {useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';

export default function LoginPage() {
  const user = useUser({required: false});
  const router = useRouter();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) router.replace('/host'); }, [user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMessage('');
    const {data, error} = mode === 'in'
      ? await supabase.auth.signInWithPassword({email, password})
      : await supabase.auth.signUp({email, password, options: {data: {name}, emailRedirectTo: location.origin}});
    setBusy(false);
    if (error) return setMessage(error.message);
    if (mode === 'up' && !data.session) setMessage('Check your email for a confirmation link, then sign in.');
  }

  return (
    <main className="auth">
      <h1 className="brand">Live Poll</h1>
      <p className="muted">Host sign-in. Use the same account as your Corkboard Kanban board.</p>
      <form onSubmit={submit} className="stack">
        {mode === 'up' && (
          <label>Your name<input value={name} onChange={e => setName(e.target.value)} required autoComplete="name" /></label>
        )}
        <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></label>
        <label>Password
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
        </label>
        {message && <p role="status" className="notice">{message}</p>}
        <button className="primary" disabled={busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button className="link" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMessage(''); }}>
        {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
      </button>
      <p className="muted">Joining a poll? <Link href="/">Enter the code here</Link>. No account needed.</p>
    </main>
  );
}
