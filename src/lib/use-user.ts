'use client';
import {useEffect, useState} from 'react';
import {useRouter} from 'next/navigation';
import type {User} from '@supabase/supabase-js';
import {supabase} from './supabase';

// undefined while loading, null when signed out. Host pages need a real account (same as the Kanban app),
// so anonymous students count as signed out there; pages that need one send you to /login.
export function useUser({required = true, allowAnonymous = false} = {}) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const router = useRouter();
  useEffect(() => {
    supabase.auth.getSession().then(({data}) => setUser(data.session?.user ?? null));
    const {data} = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  const visible = user?.is_anonymous && !allowAnonymous ? null : user;
  useEffect(() => {
    if (required && visible === null) router.replace('/login');
  }, [required, visible, router]);
  return visible;
}
