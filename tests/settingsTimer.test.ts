import { describe, expect, it } from 'vitest';
import { stepped } from '../src/ui/SettingsTimer';

describe('the plus and minus beside a length', () => {
  const focus = { min: 1, max: 180, step: 5 };

  it('goes to the next round value', () => {
    expect([stepped(25, 1, focus), stepped(25, -1, focus)]).toEqual([30, 20]);
    expect([stepped(27, 1, focus), stepped(27, -1, focus)]).toEqual([30, 25]);
  });

  it('stops at the ends, and gets back to round values from them', () => {
    expect([stepped(178, 1, focus), stepped(180, 1, focus), stepped(3, -1, focus), stepped(1, -1, focus)]).toEqual([180, 180, 1, 1]);
    expect(stepped(1, 1, focus)).toBe(5);
  });

  it('moves one at a time where every number is round', () => {
    const count = { min: 1, max: 12, step: 1 };
    expect([stepped(4, 1, count), stepped(4, -1, count), stepped(12, 1, count)]).toEqual([5, 3, 12]);
  });
});
