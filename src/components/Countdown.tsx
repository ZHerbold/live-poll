'use client';
import {useState} from 'react';
import {serverNow} from '@/lib/use-countdown';

// The seconds left inside a ring that drains continuously. The ring is one CSS animation, started part-way
// through to match the database clock, so it glides instead of stepping once a second. When voting closes it
// fades out but keeps its space, so nothing on the page moves.
export function Countdown({startedAt, limit, left, hidden, small}: {
  startedAt: string; limit: number; left: number; hidden: boolean; small?: boolean;
}) {
  // Worked out once when this question's countdown appears (its key is the question).
  const [elapsed] = useState(() => Math.max(0, (serverNow() - Date.parse(startedAt)) / 1000));
  return (
    <div className={`countdown${small ? ' small' : ''}${left <= 5 ? ' ending' : ''}${hidden ? ' gone' : ''}`}
      role="timer" aria-label={`${left} seconds left`} aria-hidden={hidden}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="ring-track" cx="50" cy="50" r="45" />
        <circle className="ring" cx="50" cy="50" r="45" pathLength={1}
          style={{animationDuration: `${limit}s`, animationDelay: `-${elapsed}s`}} />
      </svg>
      <span>{left}</span>
    </div>
  );
}
