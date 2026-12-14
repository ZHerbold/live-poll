import {createClient} from '@supabase/supabase-js';

// The anon key is public by design; Row Level Security in the database decides what each user can see.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);
