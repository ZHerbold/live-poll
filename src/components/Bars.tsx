// Live bar chart: one chalk-colored bar per choice, sized against the leading choice.
export function Bars({choices, counts, mine}: {choices: string[]; counts: number[]; mine?: number}) {
  const total = counts.reduce((a, b) => a + b, 0);
  const top = Math.max(1, ...counts);
  return (
    <ol className="bars" aria-label={`${total} ${total === 1 ? 'vote' : 'votes'}`}>
      {choices.map((choice, i) => (
        <li key={i} className={`bar chalk-${i}`} aria-label={`${choice}: ${counts[i]} ${counts[i] === 1 ? 'vote' : 'votes'}`}>
          <span className="bar-label">{choice}{mine === i && <span className="yours"> (your vote)</span>}</span>
          <span className="bar-track"><span className="bar-fill" style={{width: `${(counts[i] / top) * 100}%`}} /></span>
          <span className="bar-count">{counts[i]}</span>
        </li>
      ))}
    </ol>
  );
}
