import { beforeEach, describe, expect, it } from 'vitest';
import { createMockApi } from './mock';
import type { Session, TrackerApi } from '../types';

let session: Session | null;
let api: TrackerApi;
const login = (id: string, officer = false) => { session = { member_id: id, display_name: id, role: officer ? 'officer' : 'member' }; };
const officer = () => login('officer-alex', true);
beforeEach(() => { login('member-jordan'); api = createMockApi(() => session, () => new Date('2026-12-04T17:00:00Z')); });

describe('RFC demo behavior', () => {
  it('shows join status, capacity, FIFO positions, and promotion without awarding points', async () => {
    expect(await api.registration('event-service')).toMatchObject({ status: null, position: null });
    expect(await api.joinEvent('event-service')).toMatchObject({ status: 'registered' });
    await expect(api.joinEvent('event-service')).rejects.toMatchObject({ status: 409 });
    login('member-casey');
    expect(await api.joinEvent('event-service')).toMatchObject({ status: 'registered' });
    login('member-taylor');
    expect(await api.joinEvent('event-service')).toMatchObject({ status: 'waitlist', position: 1 });
    officer();
    expect(await api.joinEvent('event-service')).toMatchObject({ status: 'waitlist', position: 2 });
    login('member-jordan');
    expect(await api.leaveEvent('event-service')).toMatchObject({ promoted_member_id: 'member-taylor' });
    expect(await api.registration('event-service')).toMatchObject({ status: null });
    await expect(api.leaveEvent('event-service')).rejects.toMatchObject({ status: 404 });
    login('member-taylor');
    expect(await api.registration('event-service')).toMatchObject({ status: 'registered', position: null });
    expect((await api.points()).total_points).toBe(0);
    officer();
    expect(await api.registration('event-service')).toMatchObject({ status: 'waitlist', position: 1 });
    expect(await api.leaveEvent('event-service')).toMatchObject({ promoted_member_id: null });
    expect(await api.registration('event-service')).toMatchObject({ status: null });
  });

  it('checks active membership and event existence for registration operations', async () => {
    await expect(api.registration('missing')).rejects.toMatchObject({ status: 404 });
    await expect(api.joinEvent('missing')).rejects.toMatchObject({ status: 404 });
    await expect(api.leaveEvent('missing')).rejects.toMatchObject({ status: 404 });
    login('member-sam');
    await expect(api.joinEvent('event-service')).rejects.toMatchObject({ status: 403 });
    session = null;
    await expect(api.registration('event-service')).rejects.toMatchObject({ status: 401 });
    await expect(api.joinEvent('event-service')).rejects.toMatchObject({ status: 401 });
    await expect(api.leaveEvent('event-service')).rejects.toMatchObject({ status: 401 });
  });

  it('gives selected attendees one point and a history entry immediately', async () => {
    officer();
    const records = await api.recordAttendance('event-service', ['member-jordan', 'member-casey']);
    expect(records.map(row => row.member_id)).toEqual(['member-jordan', 'member-casey']);
    login('member-jordan');
    expect(await api.points()).toEqual({ member_id: 'member-jordan', total_points: 1 });
    expect((await api.history()).items).toEqual([{ ...records[0], event_name: 'Community service morning' }]);
    login('member-casey');
    expect((await api.points()).total_points).toBe(1);
    login('member-taylor');
    expect((await api.points()).total_points).toBe(0);
    expect((await api.history()).items).toEqual([]);
  });

  it('requires officers for attendance and membership changes', async () => {
    await expect(api.listActiveMembers()).rejects.toMatchObject({ status: 403 });
    await expect(api.listAttendance('event-service')).rejects.toMatchObject({ status: 403 });
    await expect(api.recordAttendance('event-service', ['member-casey'])).rejects.toMatchObject({ status: 403 });
    await expect(api.createEvent({ name: 'Meeting', starts_at: '2026-12-10T18:00:00Z', capacity: 2 })).rejects.toMatchObject({ status: 403 });
    await expect(api.addMember({ display_name: 'New member', identity_reference: 'new-account', email: 'new@example.invalid' })).rejects.toMatchObject({ status: 403 });
    await expect(api.inactivateMember('member-casey')).rejects.toMatchObject({ status: 403 });
  });

  it('paginates active members without exposing account references', async () => {
    officer();
    const first = await api.listActiveMembers({ limit: 2 });
    const second = await api.listActiveMembers({ limit: 2, cursor: first.next_cursor! });
    const roster = [...first.items, ...second.items];
    expect(roster).toHaveLength(4);
    expect(new Set(roster.map(row => row.member_id)).size).toBe(4);
    expect(roster.every(row => row.active)).toBe(true);
    expect(roster.some(row => row.member_id === 'member-sam')).toBe(false);
    expect(roster[0]).not.toHaveProperty('identity_reference');
    expect(roster[0]).not.toHaveProperty('email');
    await expect(api.listAttendance('event-service', { cursor: first.next_cursor! })).rejects.toMatchObject({ status: 400 });
  });

  it('preserves timestamps and points on retries and adds only new attendees', async () => {
    officer();
    let clock = new Date('2026-12-04T17:00:00Z');
    api = createMockApi(() => session, () => clock);
    const first = await api.recordAttendance('event-service', ['member-jordan']);
    clock = new Date('2026-12-16T18:00:00Z');
    const again = await api.recordAttendance('event-service', ['member-jordan', 'member-jordan', 'member-casey']);
    expect(again[0]).toEqual(first[0]);
    expect(again).toHaveLength(2);
    const page = await api.listAttendance('event-service', { limit: 1 });
    const next = await api.listAttendance('event-service', { limit: 1, cursor: page.next_cursor! });
    expect([...page.items, ...next.items]).toEqual(again);
    login('member-jordan');
    expect((await api.points()).total_points).toBe(1);
    expect((await api.history()).items).toEqual([{ ...first[0], event_name: 'Community service morning' }]);
  });

  it('validates the whole selection before recording attendance or points', async () => {
    officer();
    await expect(api.recordAttendance('missing', ['member-jordan'])).rejects.toMatchObject({ status: 404 });
    await expect(api.recordAttendance('event-service', ['member-jordan', 'missing'])).rejects.toMatchObject({ status: 404 });
    await expect(api.recordAttendance('event-service', ['member-jordan', 'member-sam'])).rejects.toMatchObject({ status: 409, code: 'INACTIVE_MEMBER' });
    await expect(api.recordAttendance('event-service', [])).rejects.toMatchObject({ status: 400 });
    await expect(api.recordAttendance('event-service', Array(101).fill('member-jordan'))).rejects.toMatchObject({ status: 400 });
    expect((await api.listAttendance('event-service')).items).toEqual([]);
    login('member-jordan');
    expect((await api.points()).total_points).toBe(0);
  });

  it('preserves past attendance and ranking points after inactivation', async () => {
    officer();
    await api.recordAttendance('event-service', ['member-jordan']);
    expect(await api.inactivateMember('member-jordan')).toEqual({ member_id: 'member-jordan', active: false });
    expect((await api.listAttendance('event-service')).items[0].member_id).toBe('member-jordan');
    expect((await api.listActiveMembers()).items.some(row => row.member_id === 'member-jordan')).toBe(false);
    expect((await api.leaderboard()).items.find(row => row.member_id === 'member-jordan')).toMatchObject({ active: false, total_points: 1 });
    await expect(api.recordAttendance('event-study', ['member-jordan'])).rejects.toMatchObject({ status: 409 });
    login('member-jordan');
    await expect(api.points()).rejects.toMatchObject({ status: 403 });
  });

  it('creates events with capacity and returns only event information', async () => {
    officer();
    const created = await api.createEvent({ name: 'Service', starts_at: '2026-12-10T18:00:00Z', capacity: 2 });
    expect(Object.keys(created).sort()).toEqual(['capacity', 'event_id', 'name', 'starts_at']);
    expect(created).toMatchObject({ name: 'Service', capacity: 2 });
    await api.recordAttendance(created.event_id, ['member-casey']);
    expect(await api.getEvent(created.event_id)).toEqual(created);
    await expect(api.createEvent({ name: 'Invalid', starts_at: '2026-12-10T18:00:00Z', capacity: 0 })).rejects.toMatchObject({ status: 400 });
  });

  it('counts separate attended events once each and paginates the caller history', async () => {
    officer();
    await api.recordAttendance('event-service', ['member-jordan', 'member-jordan']);
    await api.recordAttendance('event-chapter', ['member-jordan']);
    await api.recordAttendance('event-service', ['member-jordan']);
    login('member-jordan');
    const first = await api.history({ limit: 1 });
    const second = await api.history({ limit: 1, cursor: first.next_cursor! });
    expect([...first.items, ...second.items].map(row => row.event_id)).toEqual(['event-chapter', 'event-service']);
    expect(second.next_cursor).toBeNull();
    expect((await api.points()).total_points).toBe(2);
    expect(api).not.toHaveProperty('awardPoints');
    login('member-casey');
    await expect(api.history({ cursor: first.next_cursor! })).rejects.toMatchObject({ status: 400 });
  });

  it('requires a session for member reads', async () => {
    session = null;
    await expect(api.listEvents()).rejects.toMatchObject({ status: 401 });
    await expect(api.points()).rejects.toMatchObject({ status: 401 });
    await expect(api.history()).rejects.toMatchObject({ status: 401 });
    await expect(api.leaderboard()).rejects.toMatchObject({ status: 401 });
  });

  it('ranks by all-time attendance points and alphabetizes ties', async () => {
    officer();
    await api.recordAttendance('event-service', ['officer-alex', 'member-casey', 'member-jordan']);
    await api.recordAttendance('event-chapter', ['officer-alex', 'member-casey']);
    const board = await api.leaderboard();
    expect(board.items.slice(0, 3).map(row => [row.display_name, row.total_points])).toEqual([
      ['Alex Rivera', 2], ['Casey Morgan', 2], ['Jordan Lee', 1],
    ]);
  });

  it('paginates rankings and rejects cursors from other lists', async () => {
    const first = await api.leaderboard({ limit: 2 });
    const second = await api.leaderboard({ limit: 2, cursor: first.next_cursor! });
    expect(new Set([...first.items, ...second.items].map(row => row.member_id)).size).toBe(4);
    await expect(api.listEvents({ cursor: first.next_cursor! })).rejects.toMatchObject({ status: 400 });
  });

  it('lets an officer add a member while preventing duplicate account links', async () => {
    officer();
    const created = await api.addMember({ display_name: 'New member', identity_reference: 'new-account', email: ' new@example.invalid ' });
    expect(created.email).toBe('new@example.invalid');
    expect((await api.listActiveMembers()).items.some(row => row.member_id === created.member_id)).toBe(true);
    await expect(api.addMember({ display_name: 'Again', identity_reference: 'new-account', email: 'new@example.invalid' })).rejects.toMatchObject({ status: 409 });
  });
});
