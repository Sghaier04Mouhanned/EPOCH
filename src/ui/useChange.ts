import { useState } from 'react';

export interface Change<T> {
  value: T;
  /** The value before the last change; undefined until the first one. */
  previous: T | undefined;
  /** Changes since mount: 0 until the first one, so nothing animates on the first render. */
  count: number;
  /** When the last change happened, on the app's clock. */
  at: number;
}

/**
 * Notice when `value` changes, so the change can start a short animation:
 * key an element by `count` to replay a CSS animation, or compare `at` with
 * now to hold a class for a moment.
 */
export function useChange<T>(value: T, now: number): Change<T> {
  const [seen, setSeen] = useState<Change<T>>({ value, previous: undefined, count: 0, at: -Infinity });
  if (!Object.is(seen.value, value)) {
    // Updating state while rendering is how React remembers a previous value without an extra pass.
    const next = { value, previous: seen.value, count: seen.count + 1, at: now };
    setSeen(next);
    return next;
  }
  return seen;
}
