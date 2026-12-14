'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {imageUrl, supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {useCountdown} from '@/lib/use-countdown';
import {Podium, placeName} from '@/components/Podium';
import type {Participant, PollSession, Question, Standing} from '@/lib/types';

export default function Play() {
  const {id} = useParams<{id: string}>();
  const user = useUser({required: false, allowAnonymous: true});
  const [session, setSession] = useState<PollSession | null | undefined>(undefined);
  const [me, setMe] = useState<Participant | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [myVote, setMyVote] = useState<number | null>(null);
  const [myAnswer, setMyAnswer] = useState<string | null>(null);   // open questions
  const [draft, setDraft] = useState('');
  const [answer, setAnswer] = useState<number | null>(null);   // only readable once the host shows it
  const [standings, setStandings] = useState<Standing[]>([]);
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
    if (p.data && s.data && (s.data.revealed || s.data.status === 'ended')) {
      const board = await supabase.rpc('leaderboard', {p_session: id});
      setStandings(board.data ?? []);
    }
    const qid = s.data?.current_question_id;
    if (!qid) { setQuestion(null); setMyVote(null); setMyAnswer(null); setAnswer(null); return; }
    const [q, v, k] = await Promise.all([
      supabase.from('questions').select('*').eq('id', qid).maybeSingle(),
      supabase.from('responses').select('choice, answer').eq('session_id', id).eq('question_id', qid).eq('participant_id', uid).maybeSingle(),
      supabase.from('answer_keys').select('correct').eq('question_id', qid).maybeSingle(),
    ]);
    setQuestion(q.data);
    setMyVote(v.data?.choice ?? null);
    setMyAnswer(v.data?.answer ?? null);
    setAnswer(k.data?.correct ?? null);
  }, [id]);

  // Follow the host: when the session row changes (next question, answer shown, end), Realtime tells this phone.
  useEffect(() => {
    if (user === undefined) return;
    if (user === null) return setSession(null);
    void load();
    const channel = supabase.channel(`play-${id}`)
      .on('postgres_changes', {event: 'UPDATE', schema: 'public', table: 'poll_sessions', filter: `id=eq.${id}`}, () => void load())
      // Delete events can't be filtered, so check it's this phone being removed by the host.
      .on('postgres_changes', {event: 'DELETE', schema: 'public', table: 'participants'}, change => {
        if (change.old.session_id === id && change.old.user_id === user.id) void load();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user, id, load]);

  const left = useCountdown(session?.question_started_at, question?.time_limit);

  async function vote(choice: number | null, typed?: string) {
    if (!question || myVote !== null || myAnswer !== null) return;
    setBusy(true); setError('');
    const {error} = await supabase.from('responses').insert({session_id: id, question_id: question.id, choice, answer: typed ?? null});
    if (!error) setDraft('');
    setBusy(false);
    if (error) setError(error.code === '23505' ? 'You already voted on this question.' : 'Voting has closed on this question.');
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

  const mine = standings.find(s => s.nickname === me.nickname);
  const scored = standings.some(s => s.score > 0);
  const closed = session.revealed || left === 0;

  return (
    <main className="narrow">
      <p className="muted">Playing as <strong>{me.nickname}</strong>{mine && scored && <>, {mine.score.toLocaleString()} points</>}</p>
      {error && <p role="alert" className="notice">{error}</p>}

      {session.status === 'lobby' && <p className="waiting" aria-live="polite">You’re in. Waiting for the host to start…</p>}

      {session.status === 'live' && question && (
        <section aria-live="polite">
          {left !== null && !session.revealed && (
            <p className={`timer small${left <= 5 ? ' ending' : ''}`} role="timer" aria-label={`${left} seconds left`}>{left}</p>
          )}
          <h1 className="prompt" style={{fontSize: '1.75rem'}}>{question.prompt}</h1>
          {question.image_path && <img className="question-image" src={imageUrl(question.image_path)} alt={question.image_alt ?? ''} />}
          {question.kind === 'open' ? (
            myAnswer !== null ? <p className="waiting">You answered “{myAnswer}”.</p> : (
              <form className="open-answer" onSubmit={e => { e.preventDefault(); if (draft.trim()) void vote(null, draft.trim()); }}>
                <label className="sr-only" htmlFor="open-answer">Your answer</label>
                <input id="open-answer" value={draft} maxLength={40} autoComplete="off" disabled={busy || closed}
                  onChange={e => setDraft(e.target.value)} placeholder="A word or two" />
                <button className="primary" disabled={busy || closed || !draft.trim()}>Send</button>
              </form>
            )
          ) : (
          <ul className="choices">
            {question.choices.map((c, i) => (
              <li key={i}>
                <button className={`choice chalk-${i}${session.revealed && answer === i ? ' is-correct' : ''}`}
                  aria-pressed={myVote === i}
                  disabled={busy || closed || (myVote !== null && myVote !== i)} onClick={() => vote(i)}>
                  {session.revealed && answer === i && <span aria-hidden>✓ </span>}{c}
                  {session.revealed && answer === i && <span className="sr-only"> (correct answer)</span>}
                </button>
              </li>
            ))}
          </ul>
          )}
          <p className="verdict">{verdict()}</p>
        </section>
      )}

      {session.status === 'ended' && (
        <>
          {scored && mine ? (
            <section aria-live="polite">
              <p className="waiting">You finished <strong>{placeName(mine.place)}</strong> of {standings.length} with {mine.score.toLocaleString()} points.</p>
              <Podium standings={standings.slice(0, 3)} />
            </section>
          ) : <p className="waiting">That’s the end. Thanks for voting!</p>}
          <p><Link href="/" className="button-link primary">Join another quiz</Link></p>
        </>
      )}
    </main>
  );

  function verdict() {
    if (question!.kind === 'open') {
      if (myAnswer !== null) return 'Answer sent. Watch the screen for the word cloud.';
      return closed ? 'Answers are closed. Watch the screen for the word cloud.' : 'Type a short answer. You get one.';
    }
    if (!session!.revealed) {
      if (myVote !== null) return 'Vote counted. Watch the screen for results.';
      return closed ? 'Time’s up. Waiting for the host…' : 'Tap one answer. You get one vote.';
    }
    if (answer === null) return 'Voting closed. Watch the screen for results.';
    const right = `The answer was “${question!.choices[answer]}”.`;
    if (myVote === answer) return `Correct!${mine ? ` You’re ${placeName(mine.place)} with ${mine.score.toLocaleString()} points.` : ''}`;
    return myVote === null ? `Time’s up. ${right}` : `Not this time. ${right}`;
  }
}
