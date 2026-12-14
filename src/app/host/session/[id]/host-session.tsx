'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {tally} from '@/lib/tally';
import {Bars} from '@/components/Bars';
import type {Participant, PollSession, Question, Response} from '@/lib/types';

export default function HostSession() {
  const {id} = useParams<{id: string}>();
  const user = useUser();
  const [session, setSession] = useState<PollSession | null | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [people, setPeople] = useState<Participant[]>([]);
  const [votes, setVotes] = useState<Response[]>([]);
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const {data: s, error} = await supabase.from('poll_sessions').select('*, quizzes(title)').eq('id', id).maybeSingle();
    if (error) return setError(error.message);
    if (!s) return setSession(null);
    const [qs, ps, rs] = await Promise.all([
      supabase.from('questions').select('*').eq('quiz_id', s.quiz_id).order('position'),
      supabase.from('participants').select('*').eq('session_id', id).order('joined_at'),
      supabase.from('responses').select('question_id, participant_id, choice').eq('session_id', id),
    ]);
    const failed = [qs, ps, rs].find(r => r.error);
    if (failed?.error) return setError(failed.error.message);
    setSession(s);
    setTitle(s.quizzes.title);
    setQuestions(qs.data!);
    setPeople(ps.data!);
    setVotes(rs.data!);
  }, [id]);

  // Votes and joins arrive over Supabase Realtime: nobody refreshes.
  useEffect(() => {
    if (!user) return;
    setOrigin(location.host);
    void load();
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(load, 100); };
    const channel = supabase.channel(`host-${id}`)
      .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'responses', filter: `session_id=eq.${id}`}, refresh)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'participants', filter: `session_id=eq.${id}`}, refresh)
      .on('postgres_changes', {event: 'UPDATE', schema: 'public', table: 'poll_sessions', filter: `id=eq.${id}`}, refresh)
      .subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [user, id, load]);

  async function act(op: PromiseLike<{error: {message: string} | null}>) {
    const {error} = await op;
    setError(error?.message ?? '');
    await load();
  }

  if (!user || session === undefined) return <main className="stage"><p className="muted">Loading session…</p></main>;
  if (session === null) return <main className="page"><p>This session doesn’t exist or isn’t yours.</p><Link href="/host">Back to your quizzes</Link></main>;

  const index = questions.findIndex(q => q.id === session.current_question_id);
  const current = questions[index];
  const isLast = index === questions.length - 1;
  const voted = current ? votes.filter(v => v.question_id === current.id).length : 0;

  return (
    <main className="stage">
      <header className="topbar">
        <Link href="/host" className="brand">Live Poll</Link>
        <span className="muted">{title}</span>
        <span className="spacer" />
        {session.status !== 'ended' && (
          <>
            <span className="muted">Join at {origin}</span>
            <span className="code small" aria-label={`Join code ${session.code.split('').join(' ')}`}>{session.code}</span>
          </>
        )}
      </header>
      {error && <p role="alert" className="notice">{error}</p>}

      {session.status === 'lobby' && (
        <>
          <p className="join-hint">Go to <strong>{origin}</strong> and enter</p>
          <p className="code" aria-label={`Join code ${session.code.split('').join(' ')}`}>{session.code}</p>
          <h2>{people.length} {people.length === 1 ? 'person has' : 'people have'} joined</h2>
          <ul className="nicknames" aria-live="polite">{people.map(p => <li key={p.user_id}>{p.nickname}</li>)}</ul>
        </>
      )}

      {session.status === 'live' && current && (
        <>
          <p className="muted">Question {index + 1} of {questions.length}</p>
          <h1 className="prompt">{current.prompt}</h1>
          <Bars choices={current.choices} counts={tally(votes, current.id, current.choices.length)} />
          <p className="muted" aria-live="polite" style={{marginTop: '1rem'}}>{voted} of {people.length} voted</p>
        </>
      )}

      {session.status === 'ended' && (
        <>
          <h1>Results</h1>
          <p className="muted">
            {people.length} {people.length === 1 ? 'person' : 'people'} took part
            {session.ended_at && <>, ended {new Date(session.ended_at).toLocaleString()}</>}
          </p>
          <div className="stack" style={{gap: '2.5rem'}}>
            {questions.map((q, n) => (
              <section key={q.id}>
                <h2>{n + 1}. {q.prompt}</h2>
                <Bars choices={q.choices} counts={tally(votes, q.id, q.choices.length)} />
              </section>
            ))}
          </div>
        </>
      )}

      {session.status !== 'ended' && (
        <footer className="stage-foot">
          <button className="primary" onClick={() => act(supabase.rpc('advance', {p_session: id}))}>
            {session.status === 'lobby' ? 'Start first question' : isLast ? 'Finish and show results' : 'Next question'}
          </button>
          <span className="spacer" />
          <button className="danger" onClick={() => {
            if (confirm('End this session now? Students can’t vote after it ends.')) {
              void act(supabase.from('poll_sessions').update({status: 'ended', current_question_id: null, ended_at: new Date().toISOString()}).eq('id', id));
            }
          }}>End session</button>
        </footer>
      )}
    </main>
  );
}
