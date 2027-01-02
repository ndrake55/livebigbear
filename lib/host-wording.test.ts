import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hostSeasonLine, hostSizeLine, hostStripeLine, hostYearlyLine } from './host-rules';

/**
 * Jan 1, 2027. The prices were always in one place; the words around them were not. Some pages
 * sized a plan by cabins and some by texts, and the yearly line said "the trial includes up to
 * 20 guest texts" without saying what follows, so $79 a year read like 20 texts. One wording,
 * used everywhere.
 */
describe('the one wording for host plans', () => {
  it('leads with cabins, then the texts, which are the real limit', () => {
    expect(hostSizeLine('solo')).toBe('For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included.');
    expect(hostSizeLine('agency')).toBe('For 4 or more cabins. Up to 400 guest texts a month. Guest emails included.');
  });

  it('the yearly line says what the trial holds and what follows it', () => {
    expect(hostYearlyLine('solo')).toBe('7 days free, with up to 20 guest texts during the trial. Then $79 a year, with up to 80 guest texts a month. Cancel any time.');
    expect(hostYearlyLine('agency')).toBe('7 days free, with up to 100 guest texts during the trial. Then $279 a year, with up to 400 guest texts a month. Cancel any time.');
    // Bought again from the dashboard, there is no trial to describe.
    expect(hostYearlyLine('solo', false)).toBe('$79 a year, with up to 80 guest texts a month. Billed once a year until you cancel.');
    expect(hostSeasonLine('solo')).toBe('One payment. Up to 80 guest texts a month. Does not renew.');
  });

  it('the payment page says what is included, and mentions the trial only when there is one', () => {
    expect(hostStripeLine('solo', 'yearly', true)).toBe('For 1 to 3 cabins. Up to 80 guest texts a month. Guest emails included. The free trial includes up to 20 guest texts.');
    expect(hostStripeLine('solo', 'yearly', false)).toBe(hostSizeLine('solo'));
    expect(hostStripeLine('agency', 'winter', true)).toBe(hostSizeLine('agency'));
  });

  const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

  it('every place a host reads about a plan uses it', () => {
    for (const f of [
      ['app', 'hosts', 'page.tsx'],
      ['app', 'hosts', 'host-preview.tsx'],
      ['app', 'hosts', 'confirm', 'page.tsx'],
      ['app', 'hosts', 'dashboard', 'page.tsx'],
      ['lib', 'host-mail.ts'],
    ]) expect(read(...f), f.join('/')).toContain('hostSizeLine(');
    for (const f of [['app', 'hosts', 'page.tsx'], ['app', 'hosts', 'host-preview.tsx'], ['app', 'hosts', 'confirm', 'page.tsx'], ['lib', 'host-mail.ts']]) expect(read(...f), f.join('/')).toContain('hostYearlyLine(');
    expect(read('app', 'api', 'hosts', 'checkout', 'route.ts').match(/hostStripeLine\(/g)?.length).toBe(2);
    expect(read('lib', 'stripe.ts')).toContain('Guest road alerts for cabin hosts. ${opts.includes}');
  });

  it('the old wordings are gone', () => {
    const all = [['app', 'hosts', 'page.tsx'], ['app', 'hosts', 'host-preview.tsx'], ['app', 'hosts', 'confirm', 'page.tsx'], ['app', 'hosts', 'dashboard', 'page.tsx'], ['app', 'partners', '[code]', '[key]', 'page.tsx'], ['lib', 'host-mail.ts']].map((f) => read(...f)).join('\n');
    expect(all).not.toContain('The trial includes up to');
    expect(all).not.toContain('one to three cabins');
    expect(all).not.toContain('many cabins');
    expect(all).not.toMatch(/4 to 50/);
  });

  it('the Terms say the cabin numbers are a guide and the texts are the limit', () => {
    expect(read('app', 'terms', 'page.tsx')).toContain('that is a guide to choosing a size, not a limit: the guest texts are the limit.');
  });
});
