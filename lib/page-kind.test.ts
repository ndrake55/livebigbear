import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanPageKind, pageKind } from './page-kind';

describe('page kinds for counting', () => {
  it('names the kind of page, never the address', () => {
    expect(pageKind('/')).toBe('home');
    expect(pageKind('/big-bear-lake')).toBe('town');
    expect(pageKind('/roads/330')).toBe('road');
    expect(pageKind('/map')).toBe('map');
    expect(pageKind('/cameras')).toBe('cameras');
    expect(pageKind('/alerts')).toBe('alerts');
    expect(pageKind('/trails/pine-knot')).toBe('other');
  });

  it('never lets a private settings link through', () => {
    expect(pageKind('/alerts/manage?t=secret-token')).toBe('alerts');
    expect(pageKind('/alerts/text?phone=+19095551234')).toBe('alerts');
  });

  it('drops anything a browser sends that is not on the list', () => {
    expect(cleanPageKind('road')).toBe('road');
    expect(cleanPageKind('someone@example.com')).toBeNull();
    expect(cleanPageKind(undefined)).toBeNull();
  });

  it('taps send only the page kind and a public name', () => {
    const tap = readFileSync('app/tap.tsx', 'utf8');
    expect(tap).toContain('page: pageKind(window.location.pathname)');
    expect(tap).not.toMatch(/location\.href|location\.search|document\.cookie|email|phone/);
  });
});
