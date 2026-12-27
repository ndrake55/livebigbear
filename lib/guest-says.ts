/**
 * Every message the guest signup can show on a guest page. The page is told which one through
 * its address, so it only ever shows a message from this list: an address someone made up
 * cannot put words of their choosing on the page.
 */
export const GUEST_PROBLEMS: readonly string[] = [
  'Alerts are busy on this page today. Please try again tomorrow.',
  'Alerts are busy today. Please try again tomorrow.',
  'Alerts are not available on this page right now.',
  'Choose how many days you are staying.',
  'Email alerts are not available right now.',
  'Enter a US mobile number, like 909 555 1234.',
  'Enter a valid email address.',
  'Please use an email address you can open, not a temporary one.',
  'Something went wrong on our side. Please try again in a minute.',
  'Texts are busy on this page today. Please use email instead.',
  'Texts are busy today. Please use email instead.',
  'Texts are not available on this page right now. Please use email instead.',
  'That email address does not look like it can receive mail. Check the spelling.',
  'This address has used guest alerts several times lately. For alerts all season, see the Alerts page.',
  'This number has asked us to stop texting it. Reply START to one of our texts first, or use email instead.',
  'This number has used guest alerts several times lately. For alerts all season, see the Alerts page.',
  'Tick the box to agree to get texts, or use email instead.',
  'Too many codes sent to this number. Please wait an hour and try again.',
  'Too many tries from here. Please wait an hour and try again.',
];
export const guestProblem = (why: unknown): string | null => (typeof why === 'string' && GUEST_PROBLEMS.includes(why) ? why : null);
