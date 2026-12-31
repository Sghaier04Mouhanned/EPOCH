import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPref } from '../src/ui/prefs';

function storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

afterEach(() => vi.unstubAllGlobals());

describe('a look kept on this device', () => {
  it('starts on the first choice and remembers another', () => {
    const s = storage();
    vi.stubGlobal('localStorage', s);
    const pref = createPref('k', ['a', 'b']);
    const heard = vi.fn();
    const stop = pref.subscribe(heard);
    expect(pref.get()).toBe('a');
    pref.set('b');
    expect(heard).toHaveBeenCalledOnce();
    expect(createPref('k', ['a', 'b']).get()).toBe('b');
    stop();
    pref.set('a');
    expect(heard).toHaveBeenCalledOnce();
  });

  it('falls back on a value it does not know, or with no storage', () => {
    vi.stubGlobal('localStorage', storage({ k: 'gone' }));
    expect(createPref('k', ['a', 'b']).get()).toBe('a');
    vi.stubGlobal('localStorage', undefined);
    const pref = createPref('k', ['a', 'b']);
    pref.set('b');
    expect(pref.get()).toBe('b');
  });
});
