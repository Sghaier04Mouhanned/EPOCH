import { useLayoutEffect, useRef, type RefObject } from 'react';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const SHIFT = 40;

/**
 * Slide between pages of the same place, such as one day's list and the next.
 * Call the returned function just before changing the page: it keeps a copy of
 * what is shown, and once the new page is in, the copy leaves one way while
 * the new one arrives from the other. They overlap, so nothing goes blank.
 * `ghost` is an empty element laid over `page`; the copy lives in it.
 */
export function usePageSlide(page: RefObject<HTMLElement | null>, ghost: RefObject<HTMLElement | null>): (direction: 1 | -1) => void {
  const leaving = useRef<{ copy: Node; direction: 1 | -1 }>(undefined);

  useLayoutEffect(() => {
    const going = leaving.current;
    leaving.current = undefined;
    const layer = ghost.current;
    if (!going || !page.current || !layer) return;
    const { copy, direction } = going;
    layer.replaceChildren(copy);
    layer
      .animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-direction * SHIFT}px)` }], { duration: 200, easing: EASE, fill: 'forwards' })
      // A quicker next step has already put its own copy here.
      .finished.then(() => copy.parentNode === layer && layer.replaceChildren(), () => undefined);
    page.current.animate([{ opacity: 0, transform: `translateX(${direction * SHIFT}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
  });

  return (direction) => {
    if (!page.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    leaving.current = { copy: page.current.cloneNode(true), direction };
  };
}
