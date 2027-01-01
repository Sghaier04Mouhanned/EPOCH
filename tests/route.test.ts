import { describe, expect, it } from 'vitest';
import { AREAS, areaHref, parseRoute } from '../src/ui/route';

describe('addresses', () => {
  const at = (hash: string) => {
    const { screen, area, wrapped } = parseRoute(hash);
    return `${screen}${screen === 'settings' ? `/${area}` : ''}${wrapped ? ' + wrapped' : ''}`;
  };

  it('names the screen, with Wrapped over Stats', () => {
    expect(['', '#/', '#/stats', '#/stats/', '#/wrapped'].map(at)).toEqual(['timer', 'timer', 'stats', 'stats', 'stats + wrapped']);
  });

  it('names the part of Settings, the first when none is given', () => {
    expect(['#/settings', '#/settings/', '#/settings/subjects', '#/settings/data'].map(at)).toEqual([
      'settings/timer',
      'settings/timer',
      'settings/subjects',
      'settings/data',
    ]);
    expect(AREAS.map((a) => parseRoute(areaHref(a)).area)).toEqual([...AREAS]);
  });

  it('opens something for an address it does not know', () => {
    expect(['#/nope', '#/settings/nope'].map(at)).toEqual(['timer', 'settings/timer']);
  });
});
