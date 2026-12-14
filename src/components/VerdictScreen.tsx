'use client';
import {useEffect, useState} from 'react';
import {ChalkBurst} from './ChalkBurst';
import {placeName} from './Podium';

// Counts a number up from `from` to `to` over `ms`, a frame at a time, easing out so it lands softly.
function CountUp({from, to, ms = 900}: {from: number; to: number; ms?: number}) {
  const [shown, setShown] = useState(from);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(to); return; }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setShown(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [from, to, ms]);
  return <>{shown.toLocaleString()}</>;
}

// After the host shows the answer: the whole phone fades to mint (right) or pink (wrong), the score counts up,
// and a right answer gets a puff of chalk dust. Tap to see the question again.
export function VerdictScreen({right, voted, answerText, from, score, place}: {
  right: boolean; voted: boolean; answerText: string; from: number; score?: number; place?: number;
}) {
  const [closed, setClosed] = useState(false);
  return (
    <div className={`verdict-screen ${right ? 'right' : 'wrong'}${closed ? ' closed' : ''}`} role="status"
      onClick={() => setClosed(true)} onKeyDown={e => { if (e.key === 'Escape') setClosed(true); }}>
      <div className="verdict-card">
        {right && <ChalkBurst count={26} delay={150} />}
        <p className="verdict-word">{right ? 'Correct!' : voted ? 'Not this time' : 'Time’s up'}</p>
        {!right && <p>The answer was “{answerText}”.</p>}
        {score !== undefined && <p className="verdict-points"><CountUp from={from} to={score} /> points</p>}
        {place !== undefined && <p>You’re {placeName(place)}</p>}
        {/* The whole screen is tappable; this button is the same thing for keyboards and screen readers. */}
        <button className="verdict-hint" autoFocus onClick={() => setClosed(true)}>Tap to see the question</button>
      </div>
    </div>
  );
}
