'use client';
import {useEffect, useRef, useState} from 'react';
import {useFlip} from '@/lib/use-flip';
import {placeName} from './Podium';
import type {Standing} from '@/lib/types';

// Standings so far, full screen. It opens in the order from the previous question, then the rows glide into
// their new places and arrows show who moved: ▲2 up two places, ▼1 down one.
export function Leaderboard({standings, previous, after, of}: {
  standings: Standing[]; previous: Record<string, number> | null; after: number; of: number;
}) {
  const top = standings.slice(0, 10);
  const before = previous && [...top].sort((a, b) =>
    (previous[a.nickname] ?? Infinity) - (previous[b.nickname] ?? Infinity) || a.nickname.localeCompare(b.nickname));
  const [settled, setSettled] = useState(!before);
  useEffect(() => {
    if (settled) return;
    const t = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(t);
  }, [settled]);
  const list = useRef<HTMLOListElement>(null);
  useFlip(list, {duration: 650, enter: false});
  return (
    <section className="ranking" aria-label="Leaderboard">
      <h1>Leaderboard</h1>
      <p className="muted">After question {after} of {of}</p>
      <ol ref={list}>
        {(settled || !before ? top : before).map(s => {
          const was = previous?.[s.nickname];
          const moved = was === undefined ? 0 : was - s.place;
          return (
            <li key={s.nickname} data-flip={s.nickname} aria-label={`${placeName(s.place)}: ${s.nickname}, ${s.score.toLocaleString()} points`}>
              <span>{placeName(s.place)}</span>
              <strong>{s.nickname}</strong>
              <span className={`move${moved > 0 ? ' up' : moved < 0 ? ' down' : ''}${settled ? ' shown' : ''}`} aria-hidden>
                {moved > 0 ? `▲${moved}` : moved < 0 ? `▼${-moved}` : ''}
              </span>
              <span>{s.score.toLocaleString()}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
