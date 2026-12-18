import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the plain fallback page', () => {
  const text = readFileSync('app/plain-fallback.tsx', 'utf8');
  it('depends on nothing else in the site', () => {
    expect(text).not.toMatch(/^import /m);
  });
  it('sends people to the official sources', () => {
    expect(text).toContain('quickmap.dot.ca.gov');
    expect(text).toContain('roads.dot.ca.gov');
    expect(text).toContain('cad.chp.ca.gov');
    expect(text).toContain('tel:18004277623');
  });
  it('is shown for a failed page and for a failed frame', () => {
    expect(readFileSync('app/error.tsx', 'utf8')).toContain('PlainFallback');
    expect(readFileSync('app/global-error.tsx', 'utf8')).toContain('PlainFallback');
  });
});
