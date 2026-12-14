'use client';
import {startTransition, useCallback, useEffect, useRef, useState, ViewTransition} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {QuestionImage} from '@/components/QuestionImage';
import {Countdown} from '@/components/Countdown';
import {VerdictScreen} from '@/components/VerdictScreen';

const buzz = (pattern: number | number[]) => navigator.vibrate?.(pattern);   // Android only; iPhones ignore it
import {useUser} from '@/lib/use-user';
import {useCountdown} from '@/lib/use-countdown';
import {Podium, PODIUM_REVEAL_MS, placeName} from '@/components/Podium';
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

  // Loads can overlap (Realtime events arrive close together) and finish out of order. Only the newest one
  // applies, and it sets everything at once, so the screen never shows an old question or a half-updated one.
  const latest = useRef(0);
  const shownScreen = useRef('');
  const load = useCallback(async () => {
    const ticket = ++latest.current;
    const uid = (await supabase.auth.getSession()).data.session?.user.id ?? '';
    const [s, p] = await Promise.all([
      supabase.from('poll_sessions').select('*').eq('id', id).maybeSingle(),
      supabase.from('participants').select('*').eq('session_id', id).eq('user_id', uid).maybeSingle(),
    ]);
    if (s.error || p.error) { if (ticket === latest.current) setError((s.error ?? p.error)!.message); return; }
    const showScores = p.data && s.data && (s.data.revealed || s.data.status === 'ended');
    const qid = s.data?.current_question_id;
    const [board, q, v, k] = await Promise.all([
      showScores ? supabase.rpc('leaderboard', {p_session: id}) : null,
      qid ? supabase.from('questions').select('*').eq('id', qid).maybeSingle() : null,
      qid ? supabase.from('responses').select('choice, answer').eq('session_id', id).eq('question_id', qid).eq('participant_id', uid).maybeSingle() : null,
      qid ? supabase.from('answer_keys').select('correct').eq('question_id', qid).maybeSingle() : null,
    ]);
    if (ticket !== latest.current) return;   // a newer load has started; it will apply instead
    const apply = () => {
      setSession(s.data);
      setMe(p.data);
      if (board) setStandings(board.data ?? []);
      setQuestion(q?.data ?? null);
      setMyVote(v?.data?.choice ?? null);
      setMyAnswer(v?.data?.answer ?? null);
      setAnswer(k?.data?.correct ?? null);
    };
    // A new screen (next question, the end) crossfades in; anything else updates in place.
    const screen = `${s.data?.status}:${qid}:${!!p.data}`;
    if (screen !== shownScreen.current) { shownScreen.current = screen; startTransition(apply); } else apply();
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

  // The tap shows at once (no waiting on the network); if the server refuses the vote, it's taken back.
  async function vote(choice: number | null, typed?: string) {
    if (!question || myVote !== null || myAnswer !== null) return;
    setBusy(true); setError('');
    if (choice !== null) setMyVote(choice); else setMyAnswer(typed ?? null);
    buzz(15);
    const {error} = await supabase.from('responses').insert({session_id: id, question_id: question.id, choice, answer: typed ?? null});
    if (!error) setDraft('');
    setBusy(false);
    if (error) {
      setMyVote(null); setMyAnswer(null);
      setError(error.code === '23505' ? 'You already voted on this question.' : 'Voting has closed on this question.');
    }
    await load();
  }

  // The score from before this question's reveal, so the verdict screen counts up from it. Only a reveal seen
  // live counts up and buzzes; after a reload the screen just shows the score.
  const lastScore = useRef<number | undefined>(undefined);
  const [scoreBefore, setScoreBefore] = useState<{question: string; score: number} | null>(null);
  const myScore = standings.find(s => s.nickname === me?.nickname)?.score ?? (me ? 0 : undefined);
  useEffect(() => {
    if (!question || myScore === undefined) return;
    if (!session?.revealed) { lastScore.current = myScore; return; }
    if (answer === null || scoreBefore?.question === question.id) return;
    const live = lastScore.current !== undefined;
    setScoreBefore({question: question.id, score: lastScore.current ?? myScore});
    lastScore.current = myScore;
    if (live) buzz(myVote === answer ? [30, 60, 30] : 160);
  }, [question, session?.revealed, answer, myScore, myVote, scoreBefore]);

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

      <ViewTransition key={`${session.status}:${question?.id}`} enter="screen-in" exit="screen-out" default="none">
      <div>
      {session.status === 'lobby' && <p className="waiting" aria-live="polite">You’re in. Waiting for the host to start<span className="dots" aria-hidden><span>.</span><span>.</span><span>.</span></span></p>}

      {session.status === 'live' && question && (
        <section aria-live="polite">
          {left !== null && session.question_started_at && question.time_limit && (
            <Countdown key={`timer-${question.id}`} startedAt={session.question_started_at} limit={question.time_limit} left={left} hidden={session.revealed} small />
          )}
          <h1 className="prompt" style={{fontSize: '1.75rem'}}>{question.prompt}</h1>
          {question.image_path && <QuestionImage key={question.id} path={question.image_path} alt={question.image_alt} />}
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
              <li key={i} style={{'--i': i} as React.CSSProperties}>
                <button className={`choice chalk-${i}${session.revealed && answer === i ? ' is-correct' : ''}`}
                  aria-pressed={myVote === i}
                  disabled={busy || closed || (myVote !== null && myVote !== i)} onClick={() => vote(i)}>
                  {c}{session.revealed && answer === i && <span className="tick" aria-hidden>✓</span>}
                  {session.revealed && answer === i && <span className="sr-only"> (correct answer)</span>}
                </button>
              </li>
            ))}
          </ul>
          )}
          <p className="verdict">{verdict()}</p>
          {session.revealed && answer !== null && question.kind === 'choice' && scoreBefore?.question === question.id && (
            <VerdictScreen right={myVote === answer} voted={myVote !== null} answerText={question.choices[answer]}
              from={scoreBefore.score} score={mine?.score} place={mine?.place} />
          )}
        </section>
      )}

      {session.status === 'ended' && (
        <>
          {scored && mine ? (
            <section aria-live="polite">
              <p className="waiting" style={{animation: `fade-up 420ms var(--ease-out) ${PODIUM_REVEAL_MS}ms both`}}>You finished <strong>{placeName(mine.place)}</strong> of {standings.length} with {mine.score.toLocaleString()} points.</p>
              <Podium standings={standings.slice(0, 3)} />
            </section>
          ) : <p className="waiting">That’s the end. Thanks for voting!</p>}
          <p><Link href="/" className="button-link primary">Join another quiz</Link></p>
        </>
      )}
      </div>
      </ViewTransition>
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
