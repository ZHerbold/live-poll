'use client';
import {useEffect, useState} from 'react';

// Chalkboard ↔ whiteboard. Saved on this device; the page crossfades between the two.
export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.dataset.theme === 'light'), []);
  function toggle() {
    const next = !light;
    const apply = () => {
      if (next) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
      localStorage.setItem('poll-theme', next ? 'light' : 'dark');
      setLight(next);
    };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply);
    else apply();
  }
  return <button aria-pressed={light} onClick={toggle}>Whiteboard</button>;
}
