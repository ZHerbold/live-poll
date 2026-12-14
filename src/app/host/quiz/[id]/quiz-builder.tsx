'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useParams, useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {parseChoices} from '@/lib/tally';
import type {Question, Quiz} from '@/lib/types';

export default function QuizBuilder() {
  const {id} = useParams<{id: string}>();
  const user = useUser();
  const router = useRouter();
  const [quiz, setQuiz] = useState<Quiz | null | undefined>(undefined);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [locked, setLocked] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [q, qs, runs] = await Promise.all([
      supabase.from('quizzes').select('*').eq('id', id).maybeSingle(),
      supabase.from('questions').select('*').eq('quiz_id', id).order('position'),
      supabase.from('poll_sessions').select('id', {count: 'exact', head: true}).eq('quiz_id', id),
    ]);
    const failed = [q, qs, runs].find(r => r.error);
    if (failed?.error) return setError(failed.error.message);
    setQuiz(q.data);
    setQuestions(qs.data!);
    setLocked((runs.count ?? 0) > 0);
  }, [id]);
  useEffect(() => { if (user) void load(); }, [user, load]);

  const run = async (op: PromiseLike<{error: {message: string} | null}>) => {
    const {error} = await op;
    setError(error?.message ?? '');
    await load();
    return !error;
  };

  async function start() {
    const {data, error} = await supabase.rpc('start_session', {p_quiz: id});
    if (error) return setError(error.message);
    router.push(`/host/session/${data.id}`);
  }

  if (!user || quiz === undefined) return <main className="page"><p className="muted">Loading quiz…</p></main>;
  if (quiz === null) return <main className="page"><p>This quiz doesn’t exist or isn’t yours.</p><Link href="/host">Back to your quizzes</Link></main>;
  const nextPosition = questions.length ? questions[questions.length - 1].position + 1 : 0;

  return (
    <main className="page">
      <header className="topbar">
        <Link href="/host" className="brand">Live Poll</Link>
        <span className="spacer" />
        <button className="primary" disabled={questions.length === 0} onClick={start}>Start session</button>
      </header>
      <h1>{quiz.title}</h1>
      {locked && (
        <p className="notice">This quiz has been run, so its questions are locked to keep past results accurate.</p>
      )}
      {error && <p role="alert" className="notice">{error}</p>}

      <ol className="list">
        {questions.map((q, n) => (
          <li key={q.id} className="question-card" style={{display: 'block'}}>
            {editing === q.id ? (
              <QuestionForm initial={q} submitLabel="Save question" onCancel={() => setEditing(null)}
                onSubmit={async (prompt, choices) => {
                  if (await run(supabase.from('questions').update({prompt, choices}).eq('id', q.id))) setEditing(null);
                }} />
            ) : (
              <>
                <strong>{n + 1}. {q.prompt}</strong>
                <ol type="A">{q.choices.map((c, i) => <li key={i}>{c}</li>)}</ol>
                {!locked && (
                  <div className="row">
                    <button onClick={() => setEditing(q.id)}>Edit</button>
                    <button className="danger" onClick={() => {
                      if (confirm(`Delete question ${n + 1}?`)) void run(supabase.from('questions').delete().eq('id', q.id));
                    }}>Delete</button>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ol>

      {!locked && (
        <section className="question-card">
          <h2>Add a question</h2>
          <QuestionForm key={questions.length} submitLabel="Add question"
            onSubmit={(prompt, choices) => run(supabase.from('questions').insert({quiz_id: id, prompt, choices, position: nextPosition}))} />
        </section>
      )}

      <p style={{marginTop: '3rem'}}>
        <button className="danger" onClick={async () => {
          if (confirm(`Delete "${quiz.title}" and all its past results? This can’t be undone.`)
            && await run(supabase.from('quizzes').delete().eq('id', id))) router.push('/host');
        }}>Delete quiz</button>
      </p>
    </main>
  );
}

function QuestionForm({initial, submitLabel, onSubmit, onCancel}: {
  initial?: Question; submitLabel: string; onSubmit: (prompt: string, choices: string[]) => unknown; onCancel?: () => void;
}) {
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [choices, setChoices] = useState(initial?.choices.join('\n') ?? '');
  const parsed = parseChoices(choices);
  const valid = parsed.length >= 2 && parsed.length <= 6;
  return (
    <form className="stack" onSubmit={e => { e.preventDefault(); if (valid) void onSubmit(prompt.trim(), parsed); }}>
      <label>Question<input value={prompt} onChange={e => setPrompt(e.target.value)} required maxLength={300} /></label>
      <label>Choices, one per line (2 to 6)
        <textarea rows={4} value={choices} onChange={e => setChoices(e.target.value)} required />
      </label>
      {!valid && choices.trim() && <p className="muted">{parsed.length < 2 ? 'Add at least 2 choices.' : 'Use 6 choices or fewer.'}</p>}
      <div className="row">
        <button className="primary" disabled={!valid}>{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
