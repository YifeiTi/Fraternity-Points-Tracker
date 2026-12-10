import { afterEach, expect, it, vi } from 'vitest';
import { createHttpApi } from './http';
import type { AuthProvider } from '../auth';

const auth: AuthProvider = { getSession: () => null, signIn: async () => { throw new Error(); }, signOut: async () => {}, getAccessToken: async () => 'test-only' };
afterEach(() => vi.unstubAllGlobals());

it('submits selected attendee IDs using the officer bearer token', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  await createHttpApi('http://localhost:8000', auth).recordAttendance('event-test', ['member-jordan', 'member-casey']);
  expect(fetch).toHaveBeenCalledWith('http://localhost:8000/events/event-test/attendance', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ member_ids: ['member-jordan', 'member-casey'] }),
    headers: { Authorization: 'Bearer test-only', 'Content-Type': 'application/json' },
  }));
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('paginates the officer roster and attendance without sending account references', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], next_cursor: null })));
  vi.stubGlobal('fetch', fetch);
  const api = createHttpApi('http://localhost:8000', auth);
  await api.listActiveMembers({ limit: 100 });
  await api.listAttendance('event-test', { cursor: 'a+b/c=' });
  expect(fetch.mock.calls.map(call => call[0])).toEqual([
    'http://localhost:8000/members?limit=100',
    'http://localhost:8000/events/event-test/attendance?cursor=a%2Bb%2Fc%3D',
  ]);
});

it('reads attendance points and history without a manual points write method', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], next_cursor: null })));
  vi.stubGlobal('fetch', fetch);
  const api = createHttpApi('http://localhost:8000/', auth);
  await api.points();
  await api.history();
  await api.leaderboard({ limit: 100 });
  expect(fetch.mock.calls.map(call => [call[0], call[1].method])).toEqual([
    ['http://localhost:8000/members/me/points', 'GET'],
    ['http://localhost:8000/members/me/history', 'GET'],
    ['http://localhost:8000/leaderboard?limit=100', 'GET'],
  ]);
  expect(api).not.toHaveProperty('awardPoints');
});
it('preserves opaque cursors and surfaces structured API errors', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'INVALID_REQUEST', message: 'Invalid cursor' } }), { status: 400 }));
  vi.stubGlobal('fetch', fetch);
  await expect(createHttpApi('http://localhost:8000', auth).history({ cursor: 'a+b/c=' })).rejects.toMatchObject({ status: 400, code: 'INVALID_REQUEST', message: 'Invalid cursor' });
  expect(fetch.mock.calls[0][0]).toContain('cursor=a%2Bb%2Fc%3D');
});

it('uses the caller token for registration routes and preserves promotion responses', async () => {
  const registration = { event_id: 'event-test', member_id: 'caller', status: 'waitlist', position: 2 };
  const left = { event_id: 'event-test', member_id: 'caller', promoted_member_id: 'next-member' };
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(registration)))
    .mockResolvedValueOnce(new Response(JSON.stringify(registration)))
    .mockResolvedValueOnce(new Response(JSON.stringify(left)));
  vi.stubGlobal('fetch', fetch);
  const api = createHttpApi('http://localhost:8000/', auth);
  expect(await api.registration('event/test')).toEqual(registration);
  expect(await api.joinEvent('event/test')).toEqual(registration);
  expect(await api.leaveEvent('event/test')).toEqual(left);
  expect(fetch.mock.calls.map(call => [call[0], call[1]])).toEqual([
    ['http://localhost:8000/events/event%2Ftest/registration', { method: 'GET', headers: { Authorization: 'Bearer test-only' }, body: undefined }],
    ['http://localhost:8000/events/event%2Ftest/join', { method: 'POST', headers: { Authorization: 'Bearer test-only' }, body: undefined }],
    ['http://localhost:8000/events/event%2Ftest/leave', { method: 'POST', headers: { Authorization: 'Bearer test-only' }, body: undefined }],
  ]);
});
