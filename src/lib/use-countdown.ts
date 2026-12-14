'use client';
import {useEffect, useState} from 'react';
import {supabase} from './supabase';
import {secondsLeft} from './clock';

// Countdown for the current question, measured against the database clock so every screen agrees.
export function useCountdown(startedAt: string | null | undefined, limit: number | null | undefined) {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const sent = Date.now();
    void supabase.rpc('server_time').then(({data}) => {
      if (data) setOffset(Date.parse(data) - (sent + Date.now()) / 2);
    });
  }, []);
  useEffect(() => {
    if (!startedAt || !limit) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [startedAt, limit]);
  return secondsLeft(startedAt ?? null, limit ?? null, now + offset);
}
