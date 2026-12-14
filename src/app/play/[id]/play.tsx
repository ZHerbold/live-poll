'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import type {Participant, PollSession, Question} from '@/lib/types';

export default function Play() {
  const {id} = useParams<{id: string}>();
  const user = useUser({required: false, allowAnonymous: true});
  const [session, setSession] = useState<PollSession | null | undefined>(undefined);
  const [me, setMe] = useState<Participant | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [myVote, setMyVote] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const uid = (await supabase.auth.getSession()).data.session?.user.id ?? '';
    const [s, p] = await Promise.all([
      supabase.from('poll_sessions').select('*').eq('id', id).maybeSingle(),
      supabase.from('participants').select('*').eq('session_id', id).eq('user_id', uid).maybeSingle(),
    ]);
    if (s.error || p.error) return setError((s.error ?? p.error)!.message);
    setSession(s.data);
    setMe(p.data);
    const qid = s.data?.current_question_id;
    if (!qid) { setQuestion(null); setMyVote(null); return; }
    const [q, v] = await Promise.all([
      supabase.from('questions').select('*').eq('id', qid).maybeSingle(),
      supabase.from('responses').select('choice').eq('session_id', id).eq('question_id', qid).eq('participant_id', uid).maybeSingle(),
    ]);
    setQuestion(q.data);
    setMyVote(v.data?.choice ?? null);
  }, [id]);

  // Follow the host: when the session row changes (next question, end), Realtime tells this phone.
  useEffect(() => {
    if (user === undefined) return;
    if (user === null) return setSession(null);
    void load();
    const channel = supabase.channel(`play-${id}`)
      .on('postgres_changes', {event: 'UPDATE', schema: 'public', table: 'poll_sessions', filter: `id=eq.${id}`}, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user, id, load]);

  async function vote(choice: number) {
    if (!question || myVote !== null) return;
    setBusy(true); setError('');
    const {error} = await supabase.from('responses').insert({session_id: id, question_id: question.id, choice});
    setBusy(false);
    if (error) setError(error.code === '23505' ? 'You already voted on this question.' : 'That question has closed. Wait for the next one.');
    await load();
  }

  if (session === undefined) return <main className="narrow"><p className="muted">Loading…</p></main>;
  if (session === null || !me) {
    return (
      <main className="narrow">
        <h1 className="brand">Live Poll</h1>
        <p>You aren’t in this session yet.</p>
        <Link href="/">Join with a code</Link>
      </main>
    );
  }

  return (
    <main className="narrow">
      <p className="muted">Playing as <strong>{me.nickname}</strong></p>
      {error && <p role="alert" className="notice">{error}</p>}

      {session.status === 'lobby' && <p className="waiting" aria-live="polite">You’re in. Waiting for the host to start…</p>}

      {session.status === 'live' && question && (
        <section aria-live="polite">
          <h1 className="prompt" style={{fontSize: '1.75rem'}}>{question.prompt}</h1>
          <ul className="choices">
            {question.choices.map((c, i) => (
              <li key={i}>
                <button className={`choice chalk-${i}`} aria-pressed={myVote === i}
                  disabled={busy || (myVote !== null && myVote !== i)} onClick={() => vote(i)}>
                  {c}
                </button>
              </li>
            ))}
          </ul>
          <p className="muted" style={{marginTop: '1rem'}}>
            {myVote === null ? 'Tap one answer. You get one vote.' : 'Vote counted. Watch the screen for results.'}
          </p>
        </section>
      )}

      {session.status === 'ended' && <p className="waiting">That’s the end. Thanks for voting!</p>}
    </main>
  );
}
