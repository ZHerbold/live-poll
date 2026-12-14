import type {Standing} from '@/lib/types';

const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
export const placeName = ordinal;

// Top three on steps (2nd, 1st, 3rd, like a real podium), then everyone else in order.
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
            <span className="step-block">{s.place}</span>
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
