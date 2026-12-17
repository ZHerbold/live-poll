'use client';
import {useEffect, useRef} from 'react';

// Live bar chart: one chalk-colored bar per choice, sized against the leading choice.
// Once the answer is shown, the correct bar is marked and the others fade.
// When a vote lands, that bar glows and its count bumps (not on first show, so a results page doesn't flash).
// `hidden` keeps every bar empty with "?" counts (a scored question that's still open, so nobody copies the
// crowd); when it lifts, the bars slide out to their real lengths.
export function Bars({choices, counts, mine, correct, hidden = false}: {
  choices: string[]; counts: number[]; mine?: number; correct?: number | null; hidden?: boolean;
}) {
  const total = counts.reduce((a, b) => a + b, 0);
  const top = Math.max(1, ...counts);
  const shown = correct !== undefined && correct !== null;
  const live = useRef(false);
  useEffect(() => { live.current = true; }, []);
  const settled = live.current ? '' : ' settled';
  return (
    <ol className={`bars${shown ? ' answered' : ''}${hidden ? ' sealed' : ''}`}
      aria-label={hidden ? 'Votes are hidden until the answer is shown' : `${total} ${total === 1 ? 'vote' : 'votes'}`}>
      {choices.map((choice, i) => (
        <li key={i} className={`bar chalk-${i}${correct === i ? ' is-correct' : ''}`}
          aria-label={hidden ? `${choice}: votes hidden` : `${choice}: ${counts[i]} ${counts[i] === 1 ? 'vote' : 'votes'}${correct === i ? ', correct answer' : ''}`}>
          <span className="bar-label">
            {correct === i && <span className="tick" aria-hidden>✓ </span>}
            {choice}{mine === i && <span className="yours"> (your vote)</span>}
          </span>
          <span className="bar-track">
            <span className="bar-fill" style={{'--fill': hidden ? 0 : counts[i] / top} as React.CSSProperties} />
            {/* A new key per count restarts the glow animation each time a vote arrives. */}
            {!hidden && counts[i] > 0 && <span key={counts[i]} className={`bar-glow${settled}`} aria-hidden />}
          </span>
          <span className="bar-count">
            {hidden ? <span className="bar-hidden">?</span> : <span key={counts[i]} className={`bump${settled}`}>{counts[i]}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
