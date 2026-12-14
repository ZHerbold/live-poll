'use client';
import {useEffect, useState} from 'react';
import {supabase} from './supabase';
import {secondsLeft} from './clock';

// The gap between this device's clock and the database's, measured once per page load and shared,
// so every countdown (and the ring around it) agrees from its first frame.
let offset = 0;
let measuring: Promise<number> | null = null;
function serverOffset() {
  measuring ??= (async () => {
    const sent = Date.now();
    const {data} = await supabase.rpc('server_time');
    if (data) offset = Date.parse(data) - (sent + Date.now()) / 2;
    return offset;
  })();
  return measuring;
}
export const serverNow = () => Date.now() + offset;

// Countdown for the current question, measured against the database clock so every screen agrees.
export function useCountdown(startedAt: string | null | undefined, limit: number | null | undefined) {
  const [, setMeasured] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { void serverOffset().then(setMeasured); }, []);
  useEffect(() => {
    if (!startedAt || !limit) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [startedAt, limit]);
  return secondsLeft(startedAt ?? null, limit ?? null, now + offset);
}
