'use client';
import {usePathname} from 'next/navigation';

// Jump to the sister app. Dressed as a scrap of cork so it reads as "the other site".
// Hidden on student phones and the projector, where it would sit on top of a live quiz.
export function SiteSwitch() {
  const path = usePathname();
  if (path.startsWith('/play/') || path.startsWith('/host/session/')) return null;
  return (
    <a className="site-switch" href="https://its252-kanban.vercel.app">
      <span aria-hidden="true" className="site-switch-mark">📌</span>
      Corkboard <span aria-hidden="true">→</span>
    </a>
  );
}
