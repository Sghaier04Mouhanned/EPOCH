// Small choices about how Epoch looks, kept on this device in localStorage and
// shared by every open tab. A value that isn't one of the choices reads as the
// first, which is the default.

export interface PrefStore<T extends string> {
  get(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

export function createPref<T extends string>(key: string, choices: readonly [T, ...T[]]): PrefStore<T> {
  const read = (): T => {
    try {
      const saved = localStorage.getItem(key);
      return choices.find((c) => c === saved) ?? choices[0];
    } catch {
      return choices[0];
    }
  };
  let value = read();
  const listeners = new Set<() => void>();

  if (typeof window !== 'undefined') {
    // Another tab changed the choice.
    window.addEventListener('storage', (e) => {
      if (e.key !== key) return;
      value = read();
      listeners.forEach((l) => l());
    });
  }

  return {
    get: () => value,
    set(next) {
      value = next;
      try {
        localStorage.setItem(key, next);
      } catch {
        // Still applies for this visit.
      }
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** What the full-screen view shows beside the time while a focus session runs. */
export const focusViewStore = createPref('epoch.focusView.v1', ['level', 'dial', 'ruler', 'plain']);
export type FocusView = ReturnType<typeof focusViewStore.get>;

/** Whether the Timer's week shows each day whole, or split by subject. */
export const weekViewStore = createPref('epoch.weekView.v1', ['total', 'subject']);
