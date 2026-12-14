'use client';
import {useEffect, useRef} from 'react';

// Live bar chart: one chalk-colored bar per choice, sized against the leading choice.
// Once the answer is shown, the correct bar is marked and the others fade.
// When a vote lands, that bar glows and its count bumps (not on first show, so a results page doesn't flash).
export function Bars({choices, counts, mine, correct}: {
  choices: string[]; counts: number[]; mine?: number; correct?: number | null;
}) {
  const total = counts.reduce((a, b) => a + b, 0);
  const top = Math.max(1, ...counts);
  const shown = correct !== undefined && correct !== null;
  const live = useRef(false);
  useEffect(() => { live.current = true; }, []);
  const settled = live.current ? '' : ' settled';
  return (
    <ol className={`bars${shown ? ' answered' : ''}`} aria-label={`${total} ${total === 1 ? 'vote' : 'votes'}`}>
      {choices.map((choice, i) => (
        <li key={i} className={`bar chalk-${i}${correct === i ? ' is-correct' : ''}`}
          aria-label={`${choice}: ${counts[i]} ${counts[i] === 1 ? 'vote' : 'votes'}${correct === i ? ', correct answer' : ''}`}>
          <span className="bar-label">
            {correct === i && <span className="tick" aria-hidden>✓ </span>}
            {choice}{mine === i && <span className="yours"> (your vote)</span>}
          </span>
          <span className="bar-track">
            <span className="bar-fill" style={{'--fill': counts[i] / top} as React.CSSProperties} />
            {/* A new key per count restarts the glow animation each time a vote arrives. */}
            {counts[i] > 0 && <span key={counts[i]} className={`bar-glow${settled}`} aria-hidden />}
          </span>
          <span className="bar-count"><span key={counts[i]} className={`bump${settled}`}>{counts[i]}</span></span>
        </li>
      ))}
    </ol>
  );
}
