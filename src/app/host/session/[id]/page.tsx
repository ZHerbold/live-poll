import {Suspense} from 'react';
import HostSession from './host-session';

// useParams() reads the URL, so Next 16 needs a Suspense fallback for the prerendered shell.
export default function Page() {
  return (
    <Suspense fallback={<main className="page"><p className="muted">Loading session…</p></main>}>
      <HostSession />
    </Suspense>
  );
}
