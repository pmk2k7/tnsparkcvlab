import { describe, expect, it } from 'vitest';
import { displayFontSize } from '../src/lib/displayText';

describe('show text size', () => {
  it('grows from small to medium to large', () => {
    const small = displayFontSize('small', 500, 500);
    const medium = displayFontSize('medium', 500, 500);
    const large = displayFontSize('large', 500, 500);
    expect(small).toBeLessThan(medium);
    expect(medium).toBeLessThan(large);
  });

  it('keeps small text compact on a big preview', () => {
    expect(displayFontSize('small', 900, 800)).toBeLessThanOrEqual(18);
  });

  it('stays inside sensible bounds on a tiny preview', () => {
    expect(displayFontSize('small', 40, 40)).toBe(12);
    expect(displayFontSize('large', 40, 40)).toBe(22);
  });

  it('caps large text so it never covers the picture', () => {
    expect(displayFontSize('large', 4000, 3000)).toBe(40);
  });
});
