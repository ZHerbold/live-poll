import type {Standing} from '@/lib/types';
import {ChalkBurst} from './ChalkBurst';

const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
export const placeName = ordinal;

// The drumroll: 3rd rises, then 2nd, then a pause, then 1st with a puff of chalk dust. Phones wait this long
// before showing a student's own place, so they never give the result away before the projector.
export const PODIUM_REVEAL_MS = 3200;

// Top three on steps (2nd, 1st, 3rd, like a real podium), then everyone else in order. Everything is on the
// page from the start and only fades or rises into view, so nothing around it moves.
export function Podium({standings}: {standings: Standing[]}) {
  const top = standings.slice(0, 3);
  const steps = [top[1], top[0], top[2]].filter(Boolean);
  const rest = standings.slice(3);
  return (
    <section aria-label="Final standings">
      <ol className="podium">
        {steps.map(s => (
          <li key={s.nickname} className={`step step-${Math.min(s.place, 3)}`}
            aria-label={`${ordinal(s.place)}: ${s.nickname}, ${s.score.toLocaleString()} points`}>
            <span className="step-name">{s.nickname}</span>
            <span className="step-score">{s.score.toLocaleString()}</span>
            <span className="step-block">{s.place}{s.place === 1 && <ChalkBurst delay={2500} />}</span>
          </li>
        ))}
      </ol>
      {rest.length > 0 && (
        <ol className="standings">
          {rest.map(s => (
            <li key={s.nickname}><span>{ordinal(s.place)}</span> <strong>{s.nickname}</strong> <span>{s.score.toLocaleString()}</span></li>
          ))}
        </ol>
      )}
    </section>
  );
}
