'use client';
import {useLayoutEffect, useRef, type RefObject} from 'react';

type Box = {x: number; y: number; w: number; h: number};
// Measured against the container, so scrolling the page doesn't count as movement.
const box = (el: Element, origin: DOMRect): Box => {
  const r = el.getBoundingClientRect();
  return {x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height};
};

// FLIP: when items inside `container` move (re-sorted, resized, one removed), they glide from where they were
// instead of jumping. New items fade and grow in. Items are the elements with a data-flip="<stable key>".
// Only transform and opacity animate, so it stays smooth while React re-renders.
const POP: Keyframe[] = [{opacity: 0, transform: 'scale(0.6)'}, {opacity: 1, transform: 'none'}];

export function useFlip(container: RefObject<HTMLElement | null>,
  {duration = 420, enter = true, enterFrames = POP}: {duration?: number; enter?: boolean; enterFrames?: Keyframe[]} = {}) {
  const last = useRef(new Map<string, Box>());
  const first = useRef(true);
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const origin = root.getBoundingClientRect();
    const next = new Map<string, Box>();
    for (const el of root.querySelectorAll<HTMLElement>('[data-flip]')) {
      const key = el.dataset.flip!;
      // Where it shows right now (new layout plus any glide still running), then its new resting place.
      const shown = box(el, origin);
      for (const a of el.getAnimations()) if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) a.cancel();
      const rest = box(el, origin);
      next.set(key, rest);
      const before = last.current.get(key);
      if (!before) {
        if (enter && !first.current && !reduce) {
          el.animate(enterFrames, {duration: duration * 0.8, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)'});
        }
        continue;
      }
      // Start from the old resting place, shifted by however far a glide still had to go.
      const dx = before.x + (shown.x - rest.x) - rest.x;
      const dy = before.y + (shown.y - rest.y) - rest.y;
      const sx = rest.w ? before.w / rest.w : 1, sy = rest.h ? before.h / rest.h : 1;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) continue;
      el.animate([
        {transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`},
        {transformOrigin: 'top left', transform: 'none'},
      ], {duration: reduce ? duration / 2 : duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)'});
    }
    last.current = next;
    first.current = false;
  });
}
