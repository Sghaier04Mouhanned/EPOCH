import { useLayoutEffect, useRef, type RefObject } from 'react';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Slide a list's items from where they were to where they are now, and fade
 * in the ones that are new, so the list never jumps when an item leaves.
 * Items are told apart by their `data-flip` attribute. Runs after every
 * render; nothing moves unless the layout changed (a resize doesn't count).
 */
export function useFlip(list: RefObject<HTMLElement | null>): void {
  const last = useRef<{ width: number; tops: Map<string, number> }>(undefined);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>(':scope > [data-flip]')];
    const tops = new Map(items.map((item) => [item.dataset.flip ?? '', item.offsetTop]));
    const before = last.current;
    last.current = { width: el.offsetWidth, tops };
    if (!before || before.width !== el.offsetWidth || reducedMotion()) return;

    for (const item of items) {
      const was = before.tops.get(item.dataset.flip ?? '');
      if (was === undefined) {
        item.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], {
          duration: 260,
          delay: 120,
          easing: EASE,
          fill: 'backwards',
        });
      } else if (was !== item.offsetTop) {
        item.animate([{ transform: `translateY(${was - item.offsetTop}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
      }
    }
  });
}
