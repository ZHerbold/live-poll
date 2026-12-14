'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {duplicateQuiz} from '@/lib/duplicate-quiz';
import type {PollSession, Quiz} from '@/lib/types';

type QuizRow = Quiz & {questions: {count: number}[]};
type SessionRow = PollSession & {quizzes: {title: string}; participants: {count: number}[]};

export default function HostHome() {
  const user = useUser();
  const router = useRouter();
  const [quizzes, setQuizzes] = useState<QuizRow[] | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [q, s] = await Promise.all([
      supabase.from('quizzes').select('*, questions(count)').order('created_at', {ascending: false}),
      supabase.from('poll_sessions').select('*, quizzes(title), participants(count)').order('created_at', {ascending: false}),
    ]);
    if (q.error || s.error) return setError((q.error ?? s.error)!.message);
    setQuizzes(q.data as QuizRow[]);
    setSessions(s.data as SessionRow[]);
  }, []);
  useEffect(() => { if (user) void load(); }, [user, load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const {data, error} = await supabase.from('quizzes').insert({title}).select('id').single();
    if (error) return setError(error.message);
    router.push(`/host/quiz/${data.id}`);
  }

  async function duplicate(quizId: string) {
    const result = await duplicateQuiz(quizId);
    if ('error' in result) return setError(result.error);
    router.push(`/host/quiz/${result.id}`);
  }

  async function start(quizId: string) {
    const {data, error} = await supabase.rpc('start_session', {p_quiz: quizId});
    if (error) return setError(error.message);
    router.push(`/host/session/${data.id}`);
  }

  if (!user) return null;
  return (
    <main className="page">
      <header className="topbar">
        <span className="brand">Live Poll</span>
        <span className="spacer" />
        <span className="muted">{user.email}</span>
        <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </header>

      <h1>Your quizzes</h1>
      {error && <p role="alert" className="notice">{error}</p>}
      {quizzes?.length === 0 && <p className="muted">No quizzes yet. Name one below, then add questions.</p>}
      <ul className="list">
        {quizzes?.map(q => {
          const count = q.questions[0]?.count ?? 0;
          return (
            <li key={q.id}>
              <span className="title">{q.title}</span>
              <span className="muted">{count} {count === 1 ? 'question' : 'questions'}</span>
              <Link href={`/host/quiz/${q.id}`}>Edit</Link>
              <button className="link" onClick={() => duplicate(q.id)}>Duplicate</button>
              <button className="primary" disabled={count === 0} onClick={() => start(q.id)}>Start session</button>
            </li>
          );
        })}
      </ul>
      <form onSubmit={create} className="row">
        <label className="spacer">
          <span className="muted">New quiz</span>
          <input placeholder="Quiz title" value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} />
        </label>
        <button className="primary" style={{alignSelf: 'end'}}>Create quiz</button>
      </form>

      <h2 style={{marginTop: '2.5rem'}}>Past and running sessions</h2>
      {sessions.length === 0 && <p className="muted">Sessions you run show up here with their results.</p>}
      <ul className="list">
        {sessions.map(s => (
          <li key={s.id}>
            <span className="title">{s.quizzes.title}</span>
            <span className="muted">{new Date(s.created_at).toLocaleString()}</span>
            <span className="muted">{s.participants[0]?.count ?? 0} joined</span>
            <span>{s.status === 'ended' ? 'Ended' : 'Running'}</span>
            <Link href={`/host/session/${s.id}`}>{s.status === 'ended' ? 'Results' : 'Open'}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
