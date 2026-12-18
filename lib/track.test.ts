import { beforeEach, describe, expect, it, vi } from 'vitest';

const track = vi.fn();
vi.mock('@vercel/analytics/server', () => ({ track: (...a: unknown[]) => track(...a) }));
import { count } from './track';

describe('count', () => {
  beforeEach(() => {
    track.mockReset();
  });

  it('sends the event name and plain data, with the request when there is one', async () => {
    track.mockResolvedValue(undefined);
    const request = new Request('https://www.livebigbear.com/api/subscribe');
    await count('Email signup', { road: '330' }, request);
    expect(track).toHaveBeenCalledWith('Email signup', { road: '330' }, { request });
    await count('Text plan paid');
    expect(track).toHaveBeenLastCalledWith('Text plan paid', {}, undefined);
  });

  it('never throws and never hangs, so counting cannot break a signup or a payment', async () => {
    track.mockRejectedValue(new Error('analytics is down'));
    await expect(count('Email confirmed')).resolves.toBeUndefined();
    // Analytics that never answers: the wait gives up after a second and a half.
    track.mockReturnValue(new Promise(() => {}));
    const started = Date.now();
    await expect(count('Email unsubscribed')).resolves.toBeUndefined();
    expect(Date.now() - started).toBeLessThan(2500);
  });
});
