import { afterEach, expect, it, vi } from 'vitest';
import { createHttpApi } from './http';
import type { AuthProvider } from '../auth';

const auth: AuthProvider = { getSession: () => null, signIn: async () => { throw new Error(); }, signOut: async () => {}, getAccessToken: async () => 'test-only' };
afterEach(() => vi.unstubAllGlobals());

it('sends bearer credentials and the approved award payload', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ amount: 1 }), { status: 201 }));
  vi.stubGlobal('fetch', fetch);
  await createHttpApi('http://localhost:8000/', auth).awardPoints('member-test', { amount: 1, reason: 'Service', event_id: 'event-test' });
  expect(fetch).toHaveBeenCalledWith('http://localhost:8000/members/member-test/points', expect.objectContaining({ method: 'POST', headers: { Authorization: 'Bearer test-only', 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: 1, reason: 'Service', event_id: 'event-test' }) }));
});
it('preserves opaque cursors and surfaces structured API errors', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'INVALID_REQUEST', message: 'Invalid cursor' } }), { status: 400 }));
  vi.stubGlobal('fetch', fetch);
  await expect(createHttpApi('http://localhost:8000', auth).history(undefined, { cursor: 'a+b/c=' })).rejects.toMatchObject({ status: 400, code: 'INVALID_REQUEST', message: 'Invalid cursor' });
  expect(fetch.mock.calls[0][0]).toContain('cursor=a%2Bb%2Fc%3D');
});
