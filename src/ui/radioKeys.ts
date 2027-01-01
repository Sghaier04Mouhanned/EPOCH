// Arrow keys for a radio group made of buttons: one of them is in the Tab
// order, and the arrows (or Home and End) move between them.

import type { KeyboardEvent } from 'react';

/** Where a key leads from option `at` of `count`; the ends join up. undefined for any other key. */
export function nextOption(key: string, at: number, count: number): number | undefined {
  if (count === 0) return undefined;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (at + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (Math.max(at, 0) - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
  }
  return undefined;
}

/** For the group's onKeyDown. Moving to an option chooses it, unless `choose` is off. */
export function radioKeys(e: KeyboardEvent<HTMLElement>, choose = true) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const options = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')];
  const to = nextOption(e.key, options.indexOf(document.activeElement as HTMLButtonElement), options.length);
  if (to === undefined) return;
  e.preventDefault();
  options[to]!.focus();
  if (choose) options[to]!.click();
}
