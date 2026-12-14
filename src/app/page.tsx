'use client';
import {useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';

// Students land here: code + nickname, no account. Behind the scenes they get an anonymous Supabase sign-in,
// which is how the database knows each phone gets one vote per question.
export default function JoinPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // The lobby's QR code links to /?code=ABC123, so a scan fills the code in.
  useEffect(() => {
    const linked = new URLSearchParams(location.search).get('code')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (linked) setCode(linked);
  }, []);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const {data: {session}} = await supabase.auth.getSession();
    if (!session) {
      const {error} = await supabase.auth.signInAnonymously();
      if (error) { setBusy(false); return setError(error.message); }
    }
    const {data, error} = await supabase.rpc('join_session', {p_code: code, p_nickname: nickname});
    setBusy(false);
    if (error) return setError(error.message);
    router.push(`/play/${data}`);
  }

  return (
    <main className="narrow">
      <h1 className="brand">Live Poll</h1>
      <form onSubmit={join} className="stack">
        <label>Join code
          <input className="code-input" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
            required minLength={6} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            inputMode="text" pattern="[A-Za-z0-9]{6}" />
        </label>
        <label>Nickname
          <input value={nickname} onChange={e => setNickname(e.target.value)} required maxLength={24} autoComplete="nickname" />
        </label>
        {error && <p role="alert" className="notice">{error}</p>}
        <button className="primary" disabled={busy}>Join</button>
      </form>
      <p className="muted">Hosting a poll? <Link href="/login">Sign in</Link></p>
    </main>
  );
}
