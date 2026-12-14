'use client';
import {useEffect, useRef, useState} from 'react';
import {imageUrl} from '@/lib/supabase';

// A question's picture in a fixed-height frame, so the page never jumps when it loads; it fades in once ready.
export function QuestionImage({path, alt}: {path: string; alt?: string | null}) {
  const img = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { if (img.current?.complete) setReady(true); }, [path]);   // already cached
  return (
    <div className="question-image">
      <img ref={img} src={imageUrl(path)} alt={alt ?? ''} className={ready ? 'ready' : undefined} onLoad={() => setReady(true)} />
    </div>
  );
}
