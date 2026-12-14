'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useParams, useRouter} from 'next/navigation';
import {IMAGES, imageUrl, supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {parseChoices} from '@/lib/tally';
import {duplicateQuiz} from '@/lib/duplicate-quiz';
import type {Question, Quiz} from '@/lib/types';

// image_path / image_alt are left out when unchanged, so a quiz without pictures never sends them.
type Draft = {prompt: string; kind: Question['kind']; choices: string[]; correct: number | null; time_limit: number | null}
  & Partial<Pick<Question, 'image_path' | 'image_alt'>>;
const MAX_IMAGE = 5 * 1024 * 1024;   // the bucket's limit (migration 005)
const TIME_LIMITS = [10, 20, 30, 60];

export default function QuizBuilder() {
  const {id} = useParams<{id: string}>();
  const user = useUser();
  const router = useRouter();
  const [quiz, setQuiz] = useState<Quiz | null | undefined>(undefined);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Map<string, number>>(new Map());
  const [locked, setLocked] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [q, qs, runs, keys] = await Promise.all([
      supabase.from('quizzes').select('*').eq('id', id).maybeSingle(),
      supabase.from('questions').select('*').eq('quiz_id', id).order('position'),
      supabase.from('poll_sessions').select('id', {count: 'exact', head: true}).eq('quiz_id', id),
      supabase.from('answer_keys').select('question_id, correct, questions!inner(quiz_id)').eq('questions.quiz_id', id),
    ]);
    const failed = [q, qs, runs, keys].find(r => r.error);
    if (failed?.error) return setError(failed.error.message);
    setQuiz(q.data);
    setQuestions(qs.data!);
    setAnswers(new Map(keys.data!.map(k => [k.question_id, k.correct])));
    setLocked((runs.count ?? 0) > 0);
  }, [id]);
  useEffect(() => { if (user) void load(); }, [user, load]);

  const run = async (op: PromiseLike<{error: {message: string} | null}>) => {
    const {error} = await op;
    setError(error?.message ?? '');
    await load();
    return !error;
  };

  // Save the question, then its answer key (no key = opinion poll, no points).
  async function save(draft: Draft, questionId?: string) {
    const {correct, ...row} = draft;
    const saved = questionId
      ? await supabase.from('questions').update(row).eq('id', questionId).select('id').single()
      : await supabase.from('questions').insert({...row, quiz_id: id, position: nextPosition}).select('id').single();
    if (saved.error) { setError(saved.error.message); return false; }
    const qid = saved.data.id;
    return run(correct === null
      ? supabase.from('answer_keys').delete().eq('question_id', qid)
      : supabase.from('answer_keys').upsert({question_id: qid, correct}));
  }

  // Swap a question's position with its neighbor above (-1) or below (+1).
  function move(n: number, by: -1 | 1) {
    const a = questions[n], b = questions[n + by];
    void run(Promise.all([
      supabase.from('questions').update({position: b.position}).eq('id', a.id),
      supabase.from('questions').update({position: a.position}).eq('id', b.id),
    ]).then(rs => rs.find(r => r.error) ?? {error: null}));
  }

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
        {locked && <Link href={`/host/quiz/${id}/stats`}>How it went</Link>}
        <button className="primary" disabled={questions.length === 0} onClick={start}>Start session</button>
      </header>
      <h1>{quiz.title}</h1>
      {locked && (
        <p className="notice">
          This quiz has been run, so its questions are locked to keep past results accurate.{' '}
          <button className="link" onClick={async () => {
            const result = await duplicateQuiz(id);
            if ('error' in result) setError(result.error); else router.push(`/host/quiz/${result.id}`);
          }}>Make an editable copy</button>
        </p>
      )}
      {error && <p role="alert" className="notice">{error}</p>}

      <ol className="list">
        {questions.map((q, n) => (
          <li key={q.id} className="question-card" style={{display: 'block'}}>
            {editing === q.id ? (
              <QuestionForm initial={q} initialCorrect={answers.get(q.id) ?? null} submitLabel="Save question"
                onCancel={() => setEditing(null)}
                onSubmit={async draft => { if (await save(draft, q.id)) setEditing(null); }} />
            ) : (
              <>
                <strong>{n + 1}. {q.prompt}</strong>
                {q.image_path && <img className="question-thumb" src={imageUrl(q.image_path)} alt={q.image_alt ?? ''} />}
                {q.kind === 'choice' && <ol type="A">
                  {q.choices.map((c, i) => (
                    <li key={i} className={answers.get(q.id) === i ? 'right-answer' : undefined}>
                      {c}{answers.get(q.id) === i && <> <span aria-hidden>✓</span><span className="sr-only">(correct answer)</span></>}
                    </li>
                  ))}
                </ol>}
                <p className="muted small">
                  {q.time_limit ? `${q.time_limit} seconds` : 'No time limit'}
                  {' · '}{q.kind === 'open' ? 'Open answer, word cloud' : answers.has(q.id) ? 'Scored' : 'Opinion poll, no points'}
                </p>
                {!locked && (
                  <div className="row">
                    <button onClick={() => setEditing(q.id)}>Edit</button>
                    <button disabled={n === 0} onClick={() => move(n, -1)} aria-label={`Move question ${n + 1} up`}>↑</button>
                    <button disabled={n === questions.length - 1} onClick={() => move(n, 1)} aria-label={`Move question ${n + 1} down`}>↓</button>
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
            onSubmit={draft => save(draft)} />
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

function QuestionForm({initial, initialCorrect = null, submitLabel, onSubmit, onCancel}: {
  initial?: Question; initialCorrect?: number | null; submitLabel: string;
  onSubmit: (draft: Draft) => unknown; onCancel?: () => void;
}) {
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [kind, setKind] = useState<Question['kind']>(initial?.kind ?? 'choice');
  const [choices, setChoices] = useState(initial?.choices.join('\n') ?? '');
  const [correct, setCorrect] = useState(initialCorrect === null ? '' : String(initialCorrect));
  const [limit, setLimit] = useState(initial ? String(initial.time_limit ?? '') : '20');
  const [file, setFile] = useState<File | null>(null);
  const [dropImage, setDropImage] = useState(false);
  const [alt, setAlt] = useState(initial?.image_alt ?? '');
  const [imageError, setImageError] = useState('');
  const hasImage = !!file || (!!initial?.image_path && !dropImage);

  // Uploads a newly picked picture; returns only the picture fields that changed (undefined on a failed upload).
  async function imageFields(): Promise<Partial<Draft> | undefined> {
    if (file) {
      const uid = (await supabase.auth.getSession()).data.session!.user.id;
      const path = `${uid}/${crypto.randomUUID()}.${file.name.split('.').pop()!.toLowerCase().slice(0, 5)}`;
      const {error} = await supabase.storage.from(IMAGES).upload(path, file, {contentType: file.type});
      if (error) { setImageError(error.message); return undefined; }
      return {image_path: path, image_alt: alt.trim() || null};
    }
    // shortcut: a replaced or removed picture's file stays in Storage (a duplicated quiz may still use it); add cleanup if the bucket grows.
    if (dropImage) return {image_path: null, image_alt: null};
    if (initial?.image_path && alt.trim() !== (initial.image_alt ?? '')) return {image_alt: alt.trim() || null};
    return {};
  }
  const parsed = parseChoices(choices);
  const open = kind === 'open';
  const valid = open || (parsed.length >= 2 && parsed.length <= 6);
  const answer = correct !== '' && +correct < parsed.length ? +correct : null;   // drops an answer whose line was deleted
  return (
    <form className="stack" onSubmit={async e => {
      e.preventDefault();
      if (!valid) return;
      const image = await imageFields();
      if (image) void onSubmit({prompt: prompt.trim(), kind, choices: open ? [] : parsed, correct: open ? null : answer, time_limit: limit ? +limit : null, ...image});
    }}>
      <label>Question<input value={prompt} onChange={e => setPrompt(e.target.value)} required maxLength={300} /></label>
      <label>Question type
        <select value={kind} onChange={e => setKind(e.target.value as Question['kind'])}>
          <option value="choice">Multiple choice</option>
          <option value="open">Open answer: students type a word or two, shown as a word cloud</option>
        </select>
      </label>
      {!open && (
        <>
          <label>Choices, one per line (2 to 6)
            <textarea rows={4} value={choices} onChange={e => setChoices(e.target.value)} required />
          </label>
          <p className="row">
            <button type="button" onClick={() => { setChoices('True\nFalse'); setCorrect(''); }}>Make it True / False</button>
          </p>
          {!valid && choices.trim() &&<p className="muted">{parsed.length < 2 ? 'Add at least 2 choices.' : 'Use 6 choices or fewer.'}</p>}
        </>
      )}
      <div className="row">
        <label>Picture (optional, up to 5 MB)
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={e => {
            const picked = e.target.files?.[0] ?? null;
            setImageError(picked && picked.size > MAX_IMAGE ? 'That picture is over 5 MB. Pick a smaller one.' : '');
            setFile(picked && picked.size <= MAX_IMAGE ? picked : null);
            if (picked && picked.size > MAX_IMAGE) e.target.value = '';
          }} />
        </label>
        {initial?.image_path && !file && (
          <label className="check"><input type="checkbox" checked={dropImage} onChange={e => setDropImage(e.target.checked)} /> Remove the current picture</label>
        )}
      </div>
      {imageError && <p role="alert" className="notice">{imageError}</p>}
      {hasImage && (
        <label>Describe the picture, for students using a screen reader
          <input value={alt} onChange={e => setAlt(e.target.value)} maxLength={200} />
        </label>
      )}
      <div className="row">
        {!open && <label>Correct answer
          <select value={answer === null ? '' : String(answer)} onChange={e => setCorrect(e.target.value)}>
            <option value="">None: opinion poll, no points</option>
            {parsed.map((c, i) => <option key={i} value={i}>{'ABCDEF'[i]}. {c}</option>)}
          </select>
        </label>}
        <label>Time limit
          <select value={limit} onChange={e => setLimit(e.target.value)}>
            {TIME_LIMITS.map(t => <option key={t} value={t}>{t} seconds</option>)}
            <option value="">No limit</option>
          </select>
        </label>
      </div>
      <div className="row">
        <button className="primary" disabled={!valid}>{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
