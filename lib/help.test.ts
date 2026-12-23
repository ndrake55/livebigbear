import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, hourLabel } from './prefs';

/** The help page quotes button and link labels. If one is renamed, the help page must follow. */
describe('the help page', () => {
  const help = readFileSync('app/help/page.tsx', 'utf8');
  it.each([
    ['Manage my alerts', 'app/alerts/page.tsx'],
    ['Already signed up?', 'app/alerts/page.tsx'],
    ['Choose your roads and days', 'lib/storm-mail.ts'],
    ['Unsubscribe', 'lib/storm-mail.ts'],
    ['Most texts in one day', 'app/alerts/text-section.tsx'],
    ['What to text', 'app/alerts/text-section.tsx'],
    ['Change my number', 'app/alerts/text-section.tsx'],
    ['Billing: update my card or cancel', 'app/alerts/text-section.tsx'],
    ['Confirm my email', 'app/alerts/confirm/page.tsx'],
    ['6-digit code', 'app/alerts/text-section.tsx'],
  ])('quotes "%s" as %s has it', (label, file) => {
    expect(help).toContain(label);
    expect(readFileSync(file, 'utf8')).toContain(label);
  });
  it('states the price, refund window and quiet hours the app really uses', () => {
    expect(readFileSync('app/alerts/text-section.tsx', 'utf8')).toContain("TEXT_PRICE = '$24 a year'");
    expect(help).toContain('$24 a year');
    expect(readFileSync('app/terms/page.tsx', 'utf8')).toContain('within 14 days of a charge');
    expect(help).toContain('within 14 days of a charge');
    expect(help).toContain(`${hourLabel(DEFAULT_PREFS.quietFrom)} to ${hourLabel(DEFAULT_PREFS.quietTo)}`);
  });
  it('says a text in quiet hours is not sent later, which is how the app works', () => {
    expect(help).toContain('It is not sent, and it is not saved up for later.');
    // wantsText refuses outright during quiet hours; nothing queues the text.
    expect(readFileSync('lib/prefs.ts', 'utf8')).toContain('if (isQuiet(prefs, hour)) return false;');
  });
});
