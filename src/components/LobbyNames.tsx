'use client';
import {useRef} from 'react';
import {useFlip} from '@/lib/use-flip';
import type {Participant} from '@/lib/types';

// Nicknames in the lobby: each new one pops in with a little wobble, and when someone is removed
// the others glide over to close the gap.
const WOBBLE: Keyframe[] = [
  {opacity: 0, transform: 'scale(0.5) rotate(-8deg)'},
  {opacity: 1, transform: 'scale(1.08) rotate(3deg)', offset: 0.6},
  {transform: 'none'},
];

export function LobbyNames({people, onRemove}: {people: Participant[]; onRemove: (p: Participant) => void}) {
  const list = useRef<HTMLUListElement>(null);
  useFlip(list, {duration: 520, enterFrames: WOBBLE});
  return (
    <ul ref={list} className="nicknames" aria-live="polite">{people.map(p => (
      <li key={p.user_id} data-flip={p.user_id}>
        {p.nickname} <button className="link remove" aria-label={`Remove ${p.nickname}`} onClick={() => onRemove(p)}>×</button>
      </li>
    ))}</ul>
  );
}
