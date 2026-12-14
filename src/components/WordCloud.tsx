'use client';
import {useRef} from 'react';
import {useFlip} from '@/lib/use-flip';

// Live word cloud for open questions: each answer in chalk, bigger the more people gave it.
// With onHide, the host can click an answer to take it off the projector.
export function WordCloud({words, mine, onHide}: {
  words: {text: string; count: number}[]; mine?: string | null; onHide?: (text: string) => void;
}) {
  const total = words.reduce((a, w) => a + w.count, 0);
  const list = useRef<HTMLUListElement>(null);
  useFlip(list);   // words re-sort and grow as answers come in: glide, don't jump
  if (!words.length) return <p className="muted cloud-empty">Answers will appear here as students send them.</p>;
  const top = words[0].count;
  return (
    <ul ref={list} className="cloud" aria-label={`${total} ${total === 1 ? 'answer' : 'answers'}`}>
      {words.map((w, i) => (
        <li key={w.text.toLowerCase()} data-flip={w.text.toLowerCase()} className={`chalk-${i % 6}`}
          style={{fontSize: `${1.125 + 2.5 * (w.count / top) ** 0.8}rem`}}
          aria-label={`${w.text}: ${w.count}${mine && mine.toLowerCase() === w.text.toLowerCase() ? ', your answer' : ''}`}>
          {onHide ? (
            <button className="cloud-word" onClick={() => onHide(w.text)} aria-label={`Hide “${w.text}”`} title="Hide this answer">
              {w.text}{w.count > 1 && <sup aria-hidden>{w.count}</sup>}
            </button>
          ) : <>{w.text}{w.count > 1 && <sup aria-hidden>{w.count}</sup>}</>}
        </li>
      ))}
    </ul>
  );
}
