import { describe, expect, it } from 'vitest';
import { parseRoute } from '../src/ui/route';

describe('addresses', () => {
  it('names the screen, with Wrapped over Stats', () => {
    expect(['', '#/', '#/stats', '#/settings', '#/settings/', '#/wrapped'].map(parseRoute)).toEqual([
      { screen: 'timer', wrapped: false },
      { screen: 'timer', wrapped: false },
      { screen: 'stats', wrapped: false },
      { screen: 'settings', wrapped: false },
      { screen: 'settings', wrapped: false },
      { screen: 'stats', wrapped: true },
    ]);
  });

  it('opens the Timer for an address it does not know', () => {
    expect(parseRoute('#/nope')).toEqual({ screen: 'timer', wrapped: false });
  });
});
