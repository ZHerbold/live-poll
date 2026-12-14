import {Suspense} from 'react';
import QuizStats from './quiz-stats';

// useParams() reads the URL, so Next 16 needs a Suspense fallback for the prerendered shell.
export default function Page() {
  return (
    <Suspense fallback={<main className="page"><p className="muted">Loading stats…</p></main>}>
      <QuizStats />
    </Suspense>
  );
}
