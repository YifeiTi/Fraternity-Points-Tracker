import { beforeEach, describe, expect, it } from 'vitest';
import { createMockApi, inSemester } from './mock';
import type { Session, TrackerApi } from '../types';

let session: Session | null;
let api: TrackerApi;
const login = (id: string, officer = false) => { session = { member_id: id, display_name: id, role: officer ? 'officer' : 'member' }; };
beforeEach(() => { login('member-jordan'); api = createMockApi(() => session, () => new Date('2026-12-04T17:00:00Z')); });

describe('approved demo rules', () => {
  it('lets an officer record selected attendees without changing points', async () => {
    login('officer-alex', true);
    const before = await api.points('member-jordan');
    const records = await api.recordAttendance('event-service', ['member-jordan', 'member-casey']);
    expect(records.map(row => row.member_id)).toEqual(['member-jordan', 'member-casey']);
    expect(await api.points('member-jordan')).toEqual(before);
    expect((await api.getEvent('event-service')).attendance_count).toBe(2);
    login('member-jordan');
    expect((await api.getEvent('event-service')).checked_in).toBe(true);
    login('member-taylor');
    expect((await api.getEvent('event-service')).checked_in).toBe(false);
  });
  it('requires an officer for the roster, attendance reads, and recording', async () => {
    await expect(api.listActiveMembers()).rejects.toMatchObject({ status: 403 });
    await expect(api.listAttendance('event-service')).rejects.toMatchObject({ status: 403 });
    await expect(api.recordAttendance('event-service', ['member-casey'])).rejects.toMatchObject({ status: 403 });
    expect((await api.getEvent('event-service')).attendance_count).toBe(0);
  });
  it('paginates active members without exposing account references', async () => {
    login('officer-alex', true);
    const first = await api.listActiveMembers({ limit: 2 });
    const second = await api.listActiveMembers({ limit: 2, cursor: first.next_cursor! });
    const roster = [...first.items, ...second.items];
    expect(roster).toHaveLength(4);
    expect(new Set(roster.map(row => row.member_id)).size).toBe(4);
    expect(roster.every(row => row.active)).toBe(true);
    expect(roster.some(row => row.member_id === 'member-sam')).toBe(false);
    expect(roster[0]).not.toHaveProperty('identity_reference');
    await expect(api.listAttendance('event-service', { cursor: first.next_cursor! })).rejects.toMatchObject({ status: 400 });
  });
  it('preserves existing timestamps and counts on retries and adds only new attendees', async () => {
    login('officer-alex', true);
    let clock = new Date('2026-12-04T17:00:00Z');
    api = createMockApi(() => session, () => clock);
    const first = await api.recordAttendance('event-service', ['member-jordan']);
    clock = new Date('2026-12-04T18:00:00Z');
    const again = await api.recordAttendance('event-service', ['member-jordan', 'member-jordan', 'member-casey']);
    expect(again[0]).toEqual(first[0]);
    expect(again).toHaveLength(2);
    const page = await api.listAttendance('event-service', { limit: 1 });
    const next = await api.listAttendance('event-service', { limit: 1, cursor: page.next_cursor! });
    expect([...page.items, ...next.items]).toEqual(again);
    expect((await api.getEvent('event-service')).attendance_count).toBe(2);
  });
  it('validates all selected members before recording anything', async () => {
    login('officer-alex', true);
    await expect(api.recordAttendance('missing', ['member-jordan'])).rejects.toMatchObject({ status: 404 });
    await expect(api.recordAttendance('event-service', ['member-jordan', 'missing'])).rejects.toMatchObject({ status: 404 });
    await expect(api.recordAttendance('event-service', ['member-jordan', 'member-sam'])).rejects.toMatchObject({ status: 409, code: 'INACTIVE_MEMBER' });
    await expect(api.recordAttendance('event-service', [])).rejects.toMatchObject({ status: 400 });
    await expect(api.recordAttendance('event-service', Array(101).fill('member-jordan'))).rejects.toMatchObject({ status: 400 });
    expect((await api.getEvent('event-service')).attendance_count).toBe(0);
  });
  it('preserves historical attendance and points when a member becomes inactive', async () => {
    login('officer-alex', true);
    const before = await api.points('member-jordan');
    await api.recordAttendance('event-service', ['member-jordan']);
    expect(await api.inactivateMember('member-jordan')).toEqual({ member_id: 'member-jordan', active: false });
    expect(await api.points('member-jordan')).toEqual(before);
    expect((await api.getEvent('event-service')).attendance_count).toBe(1);
    expect((await api.listAttendance('event-service')).items[0].member_id).toBe('member-jordan');
    expect((await api.listActiveMembers()).items.some(row => row.member_id === 'member-jordan')).toBe(false);
    await expect(api.recordAttendance('event-study', ['member-jordan'])).rejects.toMatchObject({ status: 409 });
  });
  it('creates events without codes and records attendance separately for each event', async () => {
    login('officer-alex', true);
    const created = await api.createEvent({ name: 'Service', starts_at: '2026-12-10T18:00:00Z' });
    expect(created).toMatchObject({ name: 'Service', attendance_count: 0, checked_in: false });
    await api.recordAttendance(created.event_id, ['member-casey']);
    expect((await api.getEvent(created.event_id)).attendance_count).toBe(1);
    expect((await api.getEvent('event-service')).attendance_count).toBe(0);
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
