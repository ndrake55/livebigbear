import { describe, expect, it } from 'vitest';
import { replyToList } from './mailer';

describe('the reply address on emails', () => {
  it('is used when it is one plain address', () => {
    expect(replyToList('help@example.com')).toEqual(['help@example.com']);
  });
  it('is left off when unset or not one plain address, so a typing slip cannot stop emails going out', () => {
    expect(replyToList('')).toBeUndefined();
    expect(replyToList('not an address')).toBeUndefined();
    expect(replyToList('a@example.com, b@example.com')).toBeUndefined();
    expect(replyToList('Neal <a@example.com>')).toBeUndefined();
  });
});
