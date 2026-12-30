import { useLayoutEffect, useRef, type RefObject } from 'react';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Slide a list's items from where they were to where they are now, and fade
 * in the ones that are new, so the list never jumps when an item leaves.
 * Items are told apart by their `data-flip` attribute. Runs after every
 * render; nothing moves unless the layout changed (a resize doesn't count).
 * Positions are measured within the list, so a list pushed down by something
 * above it stays still. A new `scope` is another list altogether (another
 * day, say): it is simply shown.
 */
export function useFlip(list: RefObject<HTMLElement | null>, scope?: string | number): void {
  const last = useRef<{ width: number; scope: string | number | undefined; tops: Map<string, number> }>(undefined);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>(':scope > [data-flip]')];
    const top = (item: HTMLElement) => item.offsetTop - (item.offsetParent === el ? 0 : el.offsetTop);
    const tops = new Map(items.map((item) => [item.dataset.flip ?? '', top(item)]));
    const before = last.current;
    last.current = { width: el.offsetWidth, scope, tops };
    if (!before || before.scope !== scope || before.width !== el.offsetWidth || reducedMotion()) return;

    for (const item of items) {
      const was = before.tops.get(item.dataset.flip ?? '');
      const is = top(item);
      if (was === undefined) {
        item.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], {
          duration: 260,
          delay: 120,
          easing: EASE,
          fill: 'backwards',
        });
      } else if (was !== is) {
        item.animate([{ transform: `translateY(${was - is}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
      }
    }
  });
}
