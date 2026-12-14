import {createClient} from '@supabase/supabase-js';

// The anon key is public by design; Row Level Security in the database decides what each user can see.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);

// Question pictures (migration 005) live in a public Storage bucket.
export const IMAGES = 'question-images';
export const imageUrl = (path: string) => supabase.storage.from(IMAGES).getPublicUrl(path).data.publicUrl;
