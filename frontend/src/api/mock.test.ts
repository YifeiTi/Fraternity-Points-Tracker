import { beforeEach, describe, expect, it } from 'vitest';
import { createMockApi, inSemester } from './mock';
import type { Session, TrackerApi } from '../types';

let session: Session | null;
let api: TrackerApi;
const login = (id: string, officer = false) => { session = { member_id: id, display_name: id, role: officer ? 'officer' : 'member' }; };
beforeEach(() => { login('member-jordan'); api = createMockApi(() => session, () => new Date('2026-12-04T17:00:00Z')); });

describe('approved demo rules', () => {
  it('rejects full events and requires a fresh join after a place opens', async () => {
    await expect(api.joinEvent('event-service')).rejects.toMatchObject({ status: 409, code: 'EVENT_FULL' });
    expect(await api.getEvent('event-service')).toMatchObject({ registered_count: 2, registration_status: null });
    await expect(api.leaveEvent('event-service')).rejects.toMatchObject({ status: 409, code: 'NOT_JOINED' });
    login('member-casey');
    expect(await api.leaveEvent('event-service')).toEqual({ event_id: 'event-service', status: 'removed' });
    login('member-jordan');
    expect(await api.getEvent('event-service')).toMatchObject({ registered_count: 1, registration_status: null });
    expect((await api.joinEvent('event-service')).status).toBe('registered');
    await expect(api.joinEvent('event-service')).rejects.toMatchObject({ status: 409, code: 'ALREADY_JOINED' });
  });
  it('removes inactive signups, frees capacity, and keeps points/history', async () => {
    await expect(api.joinEvent('event-service')).rejects.toMatchObject({ status: 409, code: 'EVENT_FULL' });
    login('officer-alex', true);
    const before = await api.points('member-casey');
    const result = await api.inactivateMember('member-casey');
    expect(result).toEqual({ member_id: 'member-casey', active: false, removed_registrations: 2 });
    expect(await api.points('member-casey')).toEqual(before);
    expect((await api.history('member-casey')).items.length).toBeGreaterThan(0);
    expect((await api.leaderboard({ scope: 'all_time' })).items.find(row => row.member_id === 'member-casey')?.active).toBe(false);
    login('member-casey');
    await expect(api.joinEvent('event-study')).rejects.toMatchObject({ status: 403 });
    login('member-jordan');
    expect(await api.getEvent('event-service')).toMatchObject({ registered_count: 1, registration_status: null });
    expect((await api.joinEvent('event-service')).status).toBe('registered');
  });
  it('records attendance without awarding points and disallows walk-ins', async () => {
    login('officer-alex', true);
    const before = await api.points('member-casey');
    await api.recordAttendance('event-service', 'member-casey');
    expect(await api.points('member-casey')).toEqual(before);
    await expect(api.recordAttendance('event-service', 'member-casey')).rejects.toMatchObject({ status: 409 });
    await expect(api.recordAttendance('event-service', 'member-jordan')).rejects.toMatchObject({ status: 409 });
  });
  it('enforces one point per member/event while allowing repeated eventless awards', async () => {
    login('officer-alex', true);
    await expect(api.awardPoints('member-jordan', { amount: 2, reason: 'Service', event_id: 'event-service' })).rejects.toMatchObject({ status: 400 });
    await api.awardPoints('member-jordan', { amount: 1, reason: 'Service', event_id: 'event-service' });
    await expect(api.awardPoints('member-jordan', { amount: 1, reason: 'Again', event_id: 'event-service' })).rejects.toMatchObject({ status: 409 });
    await api.awardPoints('member-jordan', { amount: 4, reason: 'Independent service' });
    await api.awardPoints('member-jordan', { amount: 4, reason: 'More service' });
  });
  it('keeps member access self-service and requires a session', async () => {
    await expect(api.points('member-casey')).rejects.toMatchObject({ status: 403 });
    session = null;
    await expect(api.listEvents()).rejects.toMatchObject({ status: 401 });
  });
  it('uses award dates for totals and alphabetizes ties', async () => {
    const winter = await api.leaderboard({ scope: 'semester', term: 'winter', year: 2026 });
    expect(winter.items.slice(0, 2).map(row => row.display_name)).toEqual(['Alex Rivera', 'Casey Morgan']);
    expect(winter.items.find(row => row.member_id === 'member-jordan')?.total_points).toBe(10);
    expect((await api.points()).total_points).toBe(17);
  });
  it('paginates without duplicates and rejects a cursor used with another filter', async () => {
    const first = await api.leaderboard({ scope: 'all_time', limit: 2 });
    const second = await api.leaderboard({ scope: 'all_time', limit: 2, cursor: first.next_cursor! });
    expect(new Set([...first.items, ...second.items].map(row => row.member_id)).size).toBe(4);
    await expect(api.leaderboard({ scope: 'semester', term: 'spring', year: 2026, cursor: first.next_cursor! })).rejects.toMatchObject({ status: 400 });
  });
});

it.each([
  ['2026-08-20T03:59:59Z', 'winter', false], ['2026-08-20T04:00:00Z', 'winter', true],
  ['2026-12-16T04:59:59Z', 'winter', true], ['2026-12-16T05:00:00Z', 'winter', false],
  ['2026-01-06T04:59:59Z', 'spring', false], ['2026-01-06T05:00:00Z', 'spring', true],
  ['2026-05-01T03:59:59Z', 'spring', true], ['2026-05-01T04:00:00Z', 'spring', false],
] as const)('uses inclusive Eastern semester boundaries: %s', (timestamp, term, expected) => {
  expect(inSemester(timestamp, term, 2026)).toBe(expected);
});
