'use client';
import {startTransition, useCallback, useEffect, useRef, useState, ViewTransition} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import QRCode from 'qrcode';
import {imageUrl, supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {useCountdown} from '@/lib/use-countdown';
import {cloud, tally} from '@/lib/tally';
import {toCsv} from '@/lib/csv';
import {Bars} from '@/components/Bars';
import {WordCloud} from '@/components/WordCloud';
import {Podium} from '@/components/Podium';
import {Leaderboard} from '@/components/Leaderboard';
import {LobbyNames} from '@/components/LobbyNames';
import {ThemeToggle} from '@/components/ThemeToggle';
import {QuestionImage} from '@/components/QuestionImage';
import {Countdown} from '@/components/Countdown';
import {applause, chime, isMuted, setMuted, tick, unlockSound} from '@/lib/sound';
import type {Participant, PollSession, Question, Response, Standing} from '@/lib/types';

export default function HostSession() {
  const {id} = useParams<{id: string}>();
  const user = useUser();
  const [session, setSession] = useState<PollSession | null | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Map<string, number>>(new Map());
  const [people, setPeople] = useState<Participant[]>([]);
  const [votes, setVotes] = useState<Response[]>([]);
  const [standings, setStandings] = useState<Standing[]>([]);
  const [origin, setOrigin] = useState('');
  const [qr, setQr] = useState('');
  // Open answers the host took off the projector, as "questionId:answer". Kept in this browser only:
  // phones never show the cloud, so the projector is the only place they need hiding.
  const hiddenKey = `poll-hidden-${id}`;
  const [hidden, setHidden] = useState<string[]>(() =>
    typeof window === 'undefined' ? [] : JSON.parse(localStorage.getItem(hiddenKey) ?? '[]'));
  const setHiddenSaved = (next: string[]) => { setHidden(next); localStorage.setItem(hiddenKey, JSON.stringify(next)); };
  const [error, setError] = useState('');
  // Projector mode: the browser's own full screen, with the host's buttons tucked away until the mouse comes near.
  const [presenting, setPresenting] = useState(false);
  const [boardFor, setBoardFor] = useState<string | null>(null);   // question after which the leaderboard is up
  useEffect(() => {
    const sync = () => setPresenting(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFullScreen = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

  // As on the phones: only the newest of overlapping loads applies, all at once.
  const latest = useRef(0);
  const shownScreen = useRef('');
  const load = useCallback(async () => {
    const ticket = ++latest.current;
    const {data: s, error} = await supabase.from('poll_sessions').select('*, quizzes(title)').eq('id', id).maybeSingle();
    if (ticket !== latest.current) return;
    if (error) return setError(error.message);
    if (!s) return setSession(null);
    const [qs, keys, ps, rs, board] = await Promise.all([
      supabase.from('questions').select('*').eq('quiz_id', s.quiz_id).order('position'),
      supabase.from('answer_keys').select('question_id, correct, questions!inner(quiz_id)').eq('questions.quiz_id', s.quiz_id),
      supabase.from('participants').select('*').eq('session_id', id).order('joined_at'),
      supabase.from('responses').select('question_id, participant_id, choice, answer, elapsed_ms').eq('session_id', id),
      supabase.rpc('leaderboard', {p_session: id}),
    ]);
    if (ticket !== latest.current) return;
    const failed = [qs, keys, ps, rs, board].find(r => r.error);
    if (failed?.error) return setError(failed.error.message);
    // Fetch every picture now, so each question's shows the moment it opens.
    for (const q of qs.data as Question[]) if (q.image_path) new Image().src = imageUrl(q.image_path);
    const apply = () => {
      setSession(s);
      setTitle(s.quizzes.title);
      setQuestions(qs.data!);
      setAnswers(new Map(keys.data!.map(k => [k.question_id, k.correct])));
      setPeople(ps.data!);
      setVotes(rs.data!);
      setStandings(board.data!);
    };
    // A new screen (lobby, next question, results) crossfades in; votes and joins just update in place.
    const screen = `${s.status}:${s.current_question_id}`;
    if (screen !== shownScreen.current) { shownScreen.current = screen; startTransition(apply); } else apply();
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

  // Drawn in this browser, so the join code never goes to a third-party QR service.
  const code = session?.code;
  useEffect(() => {
    if (code) void QRCode.toDataURL(`${location.origin}/?code=${code}`, {margin: 1, width: 480}).then(setQr);
  }, [code]);

  const index = questions.findIndex(q => q.id === session?.current_question_id);
  const current = questions[index];
  const voted = current ? votes.filter(v => v.question_id === current.id).length : 0;
  const left = useCountdown(session?.question_started_at, current?.time_limit);
  const open = session?.status === 'live' && !!current && !session.revealed;

  const act = useCallback(async (op: PromiseLike<{error: {message: string} | null}>) => {
    const {error} = await op;
    setError(error?.message ?? '');
    await load();
  }, [load]);
  const remove = (p: Participant) => {
    if (confirm(`Remove ${p.nickname}? Their answers are deleted and they can’t rejoin this session.`)) {
      void act(supabase.rpc('remove_participant', {p_session: id, p_user: p.user_id}));
    }
  };
  const reveal = useCallback(() => act(supabase.from('poll_sessions').update({revealed: true}).eq('id', id)), [act, id]);

  // Sound: browsers allow audio only after a click on the page, so the host's first click switches it on.
  const [muted, setMutedState] = useState(false);
  useEffect(() => {
    setMutedState(isMuted());
    addEventListener('pointerdown', unlockSound, {once: true});
    return () => removeEventListener('pointerdown', unlockSound);
  }, []);
  useEffect(() => { if (open && left !== null && left > 0 && left <= 5) tick(); }, [open, left]);
  // Chime when an answer is shown and applaud the podium, but only for changes seen live, not on a reload.
  const seen = useRef<{revealed?: boolean; status?: string}>({});
  useEffect(() => {
    if (!session) return;
    const before = seen.current;
    if (before.status !== undefined) {
      if (session.revealed && !before.revealed && session.status === 'live') chime();
      if (session.status === 'ended' && before.status === 'live' && answers.size > 0) applause(2.3);   // as 1st place rises
    }
    seen.current = {revealed: session.revealed, status: session.status};
  }, [session, answers.size]);

  // Everyone's place after each scored question, kept in this browser, so the leaderboard can show who moved.
  const placesKey = `poll-places-${id}`;
  const [places, setPlaces] = useState<Record<string, Record<string, number>>>(() =>
    typeof window === 'undefined' ? {} : JSON.parse(localStorage.getItem(placesKey) ?? '{}'));
  useEffect(() => {
    if (!current || !session?.revealed || !answers.has(current.id) || places[current.id] || standings.length === 0) return;
    const next = {...places, [current.id]: Object.fromEntries(standings.map(s => [s.nickname, s.place]))};
    setPlaces(next);
    localStorage.setItem(placesKey, JSON.stringify(next));
  }, [current, session?.revealed, answers, places, standings, placesKey]);

  // Show the answer by itself when time runs out or everyone has voted.
  useEffect(() => {
    if (open && (left === 0 || (people.length > 0 && voted >= people.length))) void reveal();
  }, [open, left, voted, people.length, reveal]);

  if (!user || session === undefined) return <main className="stage"><p className="muted">Loading session…</p></main>;
  if (session === null) return <main className="page"><p>This session doesn’t exist or isn’t yours.</p><Link href="/host">Back to your quizzes</Link></main>;

  // One row per answer, with each student's final score, for the teacher's gradebook.
  function downloadCsv() {
    const name = new Map(people.map(p => [p.user_id, p.nickname]));
    const rows: (string | number | null)[][] = [['Question', 'Question text', 'Student', 'Answer', 'Correct', 'Seconds to answer', 'Final score', 'Place']];
    questions.forEach((q, n) => {
      const key = answers.get(q.id);
      const theirs = votes.filter(v => v.question_id === q.id)
        .map(v => ({v, who: name.get(v.participant_id) ?? ''})).sort((a, b) => a.who.localeCompare(b.who));
      for (const {v, who} of theirs) {
        const standing = standings.find(s => s.nickname === who);
        rows.push([n + 1, q.prompt, who, q.kind === 'open' ? v.answer ?? '' : q.choices[v.choice ?? -1] ?? '',
          key === undefined ? '' : v.choice === key ? 'Yes' : 'No',
          v.elapsed_ms == null ? '' : (v.elapsed_ms / 1000).toFixed(1), standing?.score ?? '', standing?.place ?? '']);
      }
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([toCsv(rows)], {type: 'text/csv;charset=utf-8'}));
    link.download = `${title.replace(/[^\w -]+/g, '').trim() || 'quiz'} results ${new Date(session!.created_at).toLocaleDateString('en-CA')}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  // The word cloud for one open question, with click-to-hide and a way to bring hidden answers back.
  function openCloud(q: Question) {
    const words = cloud(votes, q.id);
    const isHidden = (text: string) => hidden.includes(`${q.id}:${text.toLowerCase()}`);
    const hiddenHere = words.filter(w => isHidden(w.text)).length;
    return (
      <>
        <WordCloud words={words.filter(w => !isHidden(w.text))}
          onHide={text => setHiddenSaved([...hidden, `${q.id}:${text.toLowerCase()}`])} />
        {words.length > 0 && (
          <p className="cloud-tools muted">
            <span>Click an answer to hide it from the screen.</span>
            {hiddenHere > 0 && (
              <button className="link" onClick={() => setHiddenSaved(hidden.filter(h => !h.startsWith(`${q.id}:`)))}>
                Show {hiddenHere} hidden {hiddenHere === 1 ? 'answer' : 'answers'}
              </button>
            )}
          </p>
        )}
      </>
    );
  }

  const isLast = index === questions.length - 1;
  const scored = answers.size > 0;
  const answer = current ? answers.get(current.id) ?? null : null;

  return (
    <main className={`stage${presenting ? ' presenting' : ''}`}>
      <header className="topbar" style={{viewTransitionName: 'stage-header'}}>
        <Link href="/host" className="brand">Live Poll</Link>
        <span className="muted">{title}</span>
        <span className="spacer" />
        {session.status === 'live' && (
          <>
            <span className="muted">Join at {origin}</span>
            <span className="code small" aria-label={`Join code ${session.code.split('').join(' ')}`}>{session.code}</span>
          </>
        )}
      </header>
      {error && <p role="alert" className="notice">{error}</p>}

      <ViewTransition key={`${session.status}:${session.current_question_id}:${boardFor === session.current_question_id}`}
        enter="screen-in" exit="screen-out" default="none">
      <div className="screen">
      {session.status === 'lobby' && (
        <>
          <div className="join-row">
            <div>
              <p className="join-hint">Go to <strong>{origin}</strong> and enter</p>
              <p className="code" aria-label={`Join code ${session.code.split('').join(' ')}`}>{session.code}</p>
            </div>
            {/* The QR frame is there from the start (the code is drawn a moment later), so nothing shifts when it appears. */}
            <figure className="qr">
              {qr ? <img src={qr} alt="QR code that opens the join page with this code filled in" /> : <span className="qr-blank" />}
              <figcaption className="muted">or scan to join</figcaption>
            </figure>
          </div>
          <h2>{people.length} {people.length === 1 ? 'person has' : 'people have'} joined</h2>
          <LobbyNames people={people} onRemove={remove} />
        </>
      )}

      {session.status === 'live' && current && boardFor === current.id && (
        <Leaderboard standings={standings} after={index + 1} of={questions.length}
          previous={questions.slice(0, index).reverse().map(q => places[q.id]).find(Boolean) ?? null} />
      )}

      {session.status === 'live' && current && boardFor !== current.id && (
        <>
          <div className="question-head">
            <p className="muted">Question {index + 1} of {questions.length}</p>
            {left !== null && session.question_started_at && current.time_limit && (
              <Countdown key={`timer-${current.id}`} startedAt={session.question_started_at} limit={current.time_limit} left={left} hidden={session.revealed} />
            )}
          </div>
          <h1 className="prompt">{current.prompt}</h1>
          {current.image_path && <QuestionImage key={current.id} path={current.image_path} alt={current.image_alt} />}
          {current.kind === 'open'
            ? openCloud(current)
            : <Bars choices={current.choices} counts={tally(votes, current.id, current.choices.length)}
                correct={session.revealed ? answer : null} hidden={answer !== null && !session.revealed} />}
          <div className="answer-progress">
            <span className="bar-track" aria-hidden>
              <span className="bar-fill" style={{'--fill': people.length ? Math.min(1, voted / people.length) : 0} as React.CSSProperties} />
            </span>
            <p aria-live="polite">
              {voted} of {people.length} {current.kind === 'open' ? 'answered' : 'voted'}{session.revealed && ', voting closed'}
            </p>
          </div>
          {session.revealed && scored && standings.length > 0 && (
            <ol className="leaders" aria-label="Leaders so far">
              {standings.slice(0, 5).map(s => <li key={s.nickname}><strong>{s.nickname}</strong> {s.score.toLocaleString()}</li>)}
            </ol>
          )}
        </>
      )}

      {session.status === 'ended' && (
        <>
          <h1>Results</h1>
          <p className="muted">
            {people.length} {people.length === 1 ? 'person' : 'people'} took part
            {session.ended_at && <>, ended {new Date(session.ended_at).toLocaleString()}</>}
          </p>
          {scored && standings.length > 0 && <Podium standings={standings} />}
          <div className="stack" style={{gap: '2.5rem'}}>
            {questions.map((q, n) => (
              <section key={q.id}>
                <h2>{n + 1}. {q.prompt}</h2>
                {q.image_path && <img className="question-thumb" src={imageUrl(q.image_path)} alt={q.image_alt ?? ''} />}
                {q.kind === 'open'
                  ? openCloud(q)
                  : <Bars choices={q.choices} counts={tally(votes, q.id, q.choices.length)} correct={answers.get(q.id) ?? null} />}
              </section>
            ))}
          </div>
          <footer className="stage-foot">
            <button onClick={downloadCsv}>Download results (CSV)</button>
            <Link href="/host" className="button-link primary">Back to your quizzes</Link>
          </footer>
        </>
      )}
      </div>
      </ViewTransition>

      {session.status !== 'ended' && (
        <footer className="stage-foot" style={{viewTransitionName: 'stage-foot'}}>
          {/* The main button comes first so it never moves when the buttons beside it change. */}
          <button className="primary" onClick={() => act(supabase.rpc('advance', {p_session: id}))}>
            {session.status === 'lobby' ? 'Start first question' : isLast ? 'Finish and show results' : 'Next question'}
          </button>
          {session.status === 'live' && current && session.revealed && scored && standings.length > 0 && (
            <button onClick={() => startTransition(() => setBoardFor(boardFor === current.id ? null : current.id))}>
              {boardFor === current.id ? 'Back to the question' : 'Show leaderboard'}
            </button>
          )}
          {open && <button onClick={reveal}>{answer === null ? 'Close voting' : 'Show answer'}</button>}
          <span className="spacer" />
          <ThemeToggle />
          <button aria-pressed={!muted} onClick={() => { setMuted(!muted); setMutedState(!muted); }}>{muted ? 'Sound off' : 'Sound on'}</button>
          <button onClick={toggleFullScreen}>{presenting ? 'Exit full screen' : 'Full screen'}</button>
          {session.status === 'live' && people.length > 0 && (
            <details className="people">
              <summary>{people.length} {people.length === 1 ? 'person' : 'people'}</summary>
              <ul className="nicknames">{people.map(p => (
                <li key={p.user_id}>{p.nickname} <button className="link remove" aria-label={`Remove ${p.nickname}`} onClick={() => remove(p)}>×</button></li>
              ))}</ul>
            </details>
          )}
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
