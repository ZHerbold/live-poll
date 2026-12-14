import {Suspense} from 'react';
import QuizBuilder from './quiz-builder';

// useParams() reads the URL, so Next 16 needs a Suspense fallback for the prerendered shell.
export default function Page() {
  return (
    <Suspense fallback={<main className="page"><p className="muted">Loading quiz…</p></main>}>
      <QuizBuilder />
    </Suspense>
  );
}
