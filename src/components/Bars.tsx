// Live bar chart: one chalk-colored bar per choice, sized against the leading choice.
// Once the answer is shown, the correct bar is marked and the others fade.
export function Bars({choices, counts, mine, correct}: {
  choices: string[]; counts: number[]; mine?: number; correct?: number | null;
}) {
  const total = counts.reduce((a, b) => a + b, 0);
  const top = Math.max(1, ...counts);
  const shown = correct !== undefined && correct !== null;
  return (
    <ol className={`bars${shown ? ' answered' : ''}`} aria-label={`${total} ${total === 1 ? 'vote' : 'votes'}`}>
      {choices.map((choice, i) => (
        <li key={i} className={`bar chalk-${i}${correct === i ? ' is-correct' : ''}`}
          aria-label={`${choice}: ${counts[i]} ${counts[i] === 1 ? 'vote' : 'votes'}${correct === i ? ', correct answer' : ''}`}>
          <span className="bar-label">
            {correct === i && <span className="tick" aria-hidden>✓ </span>}
            {choice}{mine === i && <span className="yours"> (your vote)</span>}
          </span>
          <span className="bar-track"><span className="bar-fill" style={{width: `${(counts[i] / top) * 100}%`}} /></span>
          <span className="bar-count">{counts[i]}</span>
        </li>
      ))}
    </ol>
  );
}
