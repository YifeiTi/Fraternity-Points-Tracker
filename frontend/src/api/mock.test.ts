import { beforeEach, describe, expect, it } from 'vitest';
import { createMockApi, inSemester } from './mock';
import type { Session, TrackerApi } from '../types';

let session: Session | null;
let api: TrackerApi;
const login = (id: string, officer = false) => { session = { member_id: id, display_name: id, role: officer ? 'officer' : 'member' }; };
beforeEach(() => { login('member-jordan'); api = createMockApi(() => session, () => new Date('2026-12-04T17:00:00Z')); });

describe('approved demo rules', () => {
  it('checks in the authenticated member immediately, without changing points', async () => {
    const before = await api.points();
    const record = await api.checkIn('event-service', 'SERVICE26');
    expect(record).toMatchObject({ member_id: 'member-jordan', event_id: 'event-service' });
    expect(await api.getEvent('event-service')).toMatchObject({ attendance_count: 1, checked_in: true });
    expect(await api.points()).toEqual(before);
    await expect(api.checkIn('event-service', 'SERVICE26')).rejects.toMatchObject({ status: 409, code: 'ALREADY_CHECKED_IN' });
    expect((await api.getEvent('event-service')).attendance_count).toBe(1);
  });
  it('rejects invalid codes and missing events without recording attendance', async () => {
    await expect(api.checkIn('event-service', 'WRONG26')).rejects.toMatchObject({ status: 403, code: 'INVALID_EVENT_CODE' });
    await expect(api.checkIn('missing', 'SERVICE26')).rejects.toMatchObject({ status: 404 });
    expect((await api.getEvent('event-service')).attendance_count).toBe(0);
  });
  it('preserves attendance and points when a member becomes inactive', async () => {
    await api.checkIn('event-service', 'SERVICE26');
    login('officer-alex', true);
    const before = await api.points('member-jordan');
    expect(await api.inactivateMember('member-jordan')).toEqual({ member_id: 'member-jordan', active: false });
    expect(await api.points('member-jordan')).toEqual(before);
    expect((await api.getEvent('event-service')).attendance_count).toBe(1);
    login('member-jordan');
    await expect(api.checkIn('event-study', 'STUDY26')).rejects.toMatchObject({ status: 403 });
  });
  it('sets a code at creation without exposing it in event responses', async () => {
    login('officer-alex', true);
    const created = await api.createEvent({ name: 'Service', starts_at: '2026-12-10T18:00:00Z', check_in_code: 'NEWCODE26' });
    expect(created).not.toHaveProperty('check_in_code');
    expect(JSON.stringify(await api.listEvents())).not.toContain('NEWCODE26');
    login('member-casey');
    await api.checkIn(created.event_id, 'NEWCODE26');
  });
  it('accepts distinct members without a capacity limit', async () => {
    for (const memberId of ['member-jordan', 'member-casey', 'member-taylor', 'officer-alex']) {
      login(memberId, memberId === 'officer-alex');
      await api.checkIn('event-service', 'SERVICE26');
    }
    expect((await api.getEvent('event-service')).attendance_count).toBe(4);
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
