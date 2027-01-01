import { describe, expect, it } from 'vitest';
import { nextOption } from '../src/ui/radioKeys';

describe('moving between options with the keyboard', () => {
  it('steps either way and joins the ends', () => {
    expect([nextOption('ArrowRight', 0, 3), nextOption('ArrowDown', 2, 3)]).toEqual([1, 0]);
    expect([nextOption('ArrowLeft', 2, 3), nextOption('ArrowUp', 0, 3)]).toEqual([1, 2]);
    expect([nextOption('Home', 2, 3), nextOption('End', 0, 3)]).toEqual([0, 2]);
  });

  it('enters at an end when none is focused yet, and leaves other keys alone', () => {
    expect([nextOption('ArrowRight', -1, 3), nextOption('ArrowLeft', -1, 3)]).toEqual([0, 2]);
    expect(nextOption('a', 0, 3)).toBeUndefined();
    expect(nextOption('ArrowRight', -1, 0)).toBeUndefined();
  });
});
