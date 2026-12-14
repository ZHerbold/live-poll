'use client';
import {useState} from 'react';

// A puff of chalk dust: small colored flecks fly out and fade. Pure CSS animation (transform and opacity),
// positioned over whatever it's placed in; nothing is shown to people who asked for reduced motion.
export function ChalkBurst({count = 22, delay = 0}: {count?: number; delay?: number}) {
  const [flecks] = useState(() => Array.from({length: count}, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const distance = 60 + Math.random() * 90;
    return {
      dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance - 30,
      spin: Math.round(Math.random() * 360), size: 5 + Math.random() * 7, color: i % 6, lag: Math.random() * 120,
    };
  }));
  return (
    <span className="chalk-burst" aria-hidden>
      {flecks.map((f, i) => (
        <span key={i} className={`fleck chalk-${f.color}`} style={{
          '--dx': `${f.dx}px`, '--dy': `${f.dy}px`, '--spin': `${f.spin}deg`, width: f.size, height: f.size * 0.6,
          animationDelay: `${delay + f.lag}ms`,
        } as React.CSSProperties} />
      ))}
    </span>
  );
}
