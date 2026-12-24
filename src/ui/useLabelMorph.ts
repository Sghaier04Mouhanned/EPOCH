import { useLayoutEffect, useRef, type RefObject } from 'react';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * When a button's words change (Start focus, Pause, Resume), ease its width
 * to fit the new ones instead of jumping, so the controls beside it glide,
 * and fade the new label in. The label is the button's `.btn-label` child.
 */
export function useLabelMorph(button: RefObject<HTMLElement | null>, label: string): void {
  const last = useRef<{ label: string; width: number }>(undefined);
  const running = useRef<Animation>(undefined);

  useLayoutEffect(() => {
    const el = button.current;
    if (!el) return;
    running.current?.cancel(); // measure the button's real width, not one mid-animation
    const width = el.offsetWidth;
    const before = last.current;
    last.current = { label, width };
    if (!before || before.label === label || reducedMotion()) return;

    el.style.overflow = 'hidden';
    const grow = el.animate([{ width: `${before.width}px` }, { width: `${width}px` }], { duration: 220, easing: EASE });
    grow.onfinish = () => {
      el.style.overflow = '';
    };
    running.current = grow;
    el.querySelector('.btn-label')?.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], {
      duration: 180,
      delay: 40,
      easing: EASE,
      fill: 'backwards',
    });
  }, [button, label]);
}
