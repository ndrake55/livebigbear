import { describe, expect, it } from 'vitest';
import { count, eventBody, eventsUrl } from './track';

const sent: { url: string; init: any }[] = [];
const ok = async (url: string, init: any) => {
  sent.push({ url, init });
  return { status: 200 };
};

describe('count', () => {
  it('posts to the public site address, never the deployment address', async () => {
    sent.length = 0;
    const request = new Request('https://www.livebigbear.com/api/subscribe', { headers: { 'user-agent': 'Safari', 'x-forwarded-for': '203.0.113.9', referer: 'https://www.livebigbear.com/alerts' } });
    await count('Email signup', { road: '330' }, request, ok, true);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://www.livebigbear.com/_vercel/insights/event');
    expect(eventsUrl()).not.toContain('vercel.app');
    expect(sent[0].init.headers).toMatchObject({ 'user-agent': 'Safari', 'x-vercel-ip': '203.0.113.9', 'x-va-server': '1' });
    expect(JSON.parse(sent[0].init.body)).toMatchObject({ en: 'Email signup', ed: { road: '330' }, o: 'https://www.livebigbear.com/alerts' });
  });

  it('sends only the event name and plain data', () => {
    const body = eventBody('Text plan paid', {}, null, 1);
    expect(Object.keys(body).sort()).toEqual(['ed', 'en', 'o', 'r', 'sdkn', 'sdkv', 'ts']);
    expect(body.ed).toBeUndefined();
    expect(body.o).toBe('https://www.livebigbear.com');
  });

  it('works without a visitor request, for calls that come from Stripe', async () => {
    sent.length = 0;
    await count('Text plan paid', {}, undefined, ok, true);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0].init.body).en).toBe('Text plan paid');
  });

  it('sends nothing from a preview or a local copy', async () => {
    sent.length = 0;
    await count('Email signup', {}, undefined, ok, false);
    expect(sent).toHaveLength(0);
  });

  it('never throws and never hangs, so counting cannot break a signup or a payment', async () => {
    const down = async () => {
      throw new Error('analytics is down');
    };
    await expect(count('Email confirmed', {}, undefined, down, true)).resolves.toBeUndefined();
    // Analytics that never answers: the wait gives up after a second and a half.
    const started = Date.now();
    await expect(count('Email unsubscribed', {}, undefined, () => new Promise(() => {}), true)).resolves.toBeUndefined();
    expect(Date.now() - started).toBeLessThan(2500);
  });
});
