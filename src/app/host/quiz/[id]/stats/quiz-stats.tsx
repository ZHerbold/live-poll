'use client';
import {useEffect, useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {questionStats, type QuestionStats} from '@/lib/stats';
import type {Question} from '@/lib/types';

// How a quiz went across every time it was run: which questions students missed, and how long they took.
export default function QuizStats() {
  const {id} = useParams<{id: string}>();
  const user = useUser();
  const [title, setTitle] = useState<string | null | undefined>(undefined);
  const [sessions, setSessions] = useState(0);
  const [people, setPeople] = useState(0);
  const [rows, setRows] = useState<QuestionStats[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const [quiz, qs, keys, runs] = await Promise.all([
        supabase.from('quizzes').select('title').eq('id', id).maybeSingle(),
        supabase.from('questions').select('*').eq('quiz_id', id).order('position'),
        supabase.from('answer_keys').select('question_id, correct, questions!inner(quiz_id)').eq('questions.quiz_id', id),
        supabase.from('poll_sessions').select('id, participants(count)').eq('quiz_id', id),
      ]);
      const failed = [quiz, qs, keys, runs].find(r => r.error);
      if (failed?.error) return setError(failed.error.message);
      const ids = runs.data!.map(s => s.id);
      // shortcut: one request, so Supabase's 1000-row default caps it at about 1000 answers; page through if a quiz gets bigger.
      const votes = ids.length ? await supabase.from('responses').select('question_id, participant_id, choice, elapsed_ms').in('session_id', ids) : {data: [], error: null};
      if (votes.error) return setError(votes.error.message);
      setTitle(quiz.data?.title ?? null);
      setSessions(ids.length);
      setPeople(runs.data!.reduce((n, s) => n + (s.participants[0]?.count ?? 0), 0));
      setRows(questionStats(qs.data as Question[], new Map(keys.data!.map(k => [k.question_id, k.correct])), votes.data!));
    })();
  }, [user, id]);

  if (!user || title === undefined) return <main className="page"><p className="muted">{error || 'Loading stats…'}</p></main>;
  if (title === null) return <main className="page"><p>This quiz doesn’t exist or isn’t yours.</p><Link href="/host">Back to your quizzes</Link></main>;

  const percent = (share: number) => `${Math.round(share * 100)}%`;
  return (
    <main className="page">
      <header className="topbar">
        <Link href="/host" className="brand">Live Poll</Link>
        <span className="spacer" />
        <Link href={`/host/quiz/${id}`}>Back to the quiz</Link>
      </header>
      <h1>{title}: how it went</h1>
      {error && <p role="alert" className="notice">{error}</p>}
      <p className="muted">
        Run {sessions} {sessions === 1 ? 'time' : 'times'}, {people} {people === 1 ? 'student' : 'students'} in all.
      </p>
      {sessions === 0 ? <p>Run this quiz to see how students do on each question.</p> : (
        <table className="stats">
          <thead>
            <tr><th scope="col">Question</th><th scope="col">Answers</th><th scope="col">Got it right</th><th scope="col">Average time</th></tr>
          </thead>
          <tbody>
            {rows.map((r, n) => (
              <tr key={r.question.id} className={r.mostMissed ? 'most-missed' : undefined}>
                <th scope="row">{n + 1}. {r.question.prompt}{r.mostMissed && <span className="tag">Most missed</span>}</th>
                <td>{r.answers}</td>
                <td>
                  {r.correctShare === null ? <span className="muted">{r.question.kind === 'open' ? 'Open answer' : r.answers ? 'Opinion poll' : '–'}</span> : (
                    <span className="share"><span className="bar-track" aria-hidden><span className="bar-fill" style={{'--fill': r.correctShare} as React.CSSProperties} /></span>{percent(r.correctShare)}</span>
                  )}
                </td>
                <td>{r.avgSeconds === null ? '–' : `${r.avgSeconds.toFixed(1)} s`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
