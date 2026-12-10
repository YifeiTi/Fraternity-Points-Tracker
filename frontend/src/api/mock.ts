/** Browser-memory demo behavior only. This is not a DynamoDB schema or backend. */
import type { Attendance, ChapterEvent, Member, Page, PageQuery, Registration, Session, TrackerApi } from '../types';
import { ApiError } from './http';

const fail = (status: number, code: string, message: string): never => { throw new ApiError(status, code, message); };
const text = (value: string) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 200;

export function createMockApi(getSession: () => Session | null, now = () => new Date()): TrackerApi {
  const members: Member[] = [
    { member_id: 'officer-alex', display_name: 'Alex Rivera', identity_reference: 'demo-alex', email: 'alex@example.invalid', active: true },
    { member_id: 'member-jordan', display_name: 'Jordan Lee', identity_reference: 'demo-jordan', email: 'jordan@example.invalid', active: true },
    { member_id: 'member-casey', display_name: 'Casey Morgan', identity_reference: 'demo-casey', email: 'casey@example.invalid', active: true },
    { member_id: 'member-taylor', display_name: 'Taylor Brooks', identity_reference: 'demo-taylor', email: 'taylor@example.invalid', active: true },
    { member_id: 'member-sam', display_name: 'Sam Chen', identity_reference: 'demo-sam', email: 'sam@example.invalid', active: false },
  ];
  const events: ChapterEvent[] = [
    { event_id: 'event-service', name: 'Community service morning', starts_at: new Date(now().getTime() + 2 * 86400000).toISOString(), capacity: 2 },
    { event_id: 'event-chapter', name: 'Weekly chapter meeting', starts_at: new Date(now().getTime() + 4 * 86400000).toISOString(), capacity: 20 },
    { event_id: 'event-study', name: 'Study night', starts_at: new Date(now().getTime() + 6 * 86400000).toISOString(), capacity: 10 },
  ];
  const attendance: Attendance[] = [];
  // Demo only: array insertion order stands in for the backend's waitlist ordering.
  const registrations: Registration[] = [];
  let sequence = 100;
  const id = (prefix: string) => `${prefix}-${++sequence}`;
  const member = (memberId: string) => members.find(item => item.member_id === memberId) ?? fail(404, 'MEMBER_NOT_FOUND', 'Member not found');
  const event = (eventId: string) => events.find(item => item.event_id === eventId) ?? fail(404, 'EVENT_NOT_FOUND', 'Event not found');
  function caller(officer = false): Session {
    const session = getSession() ?? fail(401, 'UNAUTHORIZED', 'Sign in to continue');
    if (!member(session.member_id).active) fail(403, 'FORBIDDEN', 'This membership is inactive');
    if (officer && session.role !== 'officer') fail(403, 'FORBIDDEN', 'An officer role is required');
    return session;
  }
  function registration(eventId: string, memberId: string): Registration {
    const row = registrations.find(item => item.event_id === eventId && item.member_id === memberId);
    const position = row?.status === 'waitlist'
      ? registrations.filter(item => item.event_id === eventId && item.status === 'waitlist').indexOf(row) + 1 : null;
    return { event_id: eventId, member_id: memberId, status: row?.status ?? null, position };
  }
  function page<T>(items: T[], query: PageQuery = {}, filter: string): Page<T> {
    const limit = query.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail(400, 'INVALID_REQUEST', 'Limit must be 1–100');
    let offset = 0;
    if (query.cursor !== undefined) {
      try {
        const decoded = JSON.parse(atob(query.cursor));
        if (decoded.filter !== filter || !Number.isInteger(decoded.offset) || decoded.offset < 0 || decoded.offset > items.length) throw new Error();
        offset = decoded.offset;
      } catch { fail(400, 'INVALID_REQUEST', 'Invalid cursor for this request'); }
    }
    return structuredClone({ items: items.slice(offset, offset + limit), next_cursor: offset + limit < items.length ? btoa(JSON.stringify({ filter, offset: offset + limit })) : null });
  }
  return {
    async listEvents(query) {
      caller();
      return page([...events].sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.event_id.localeCompare(b.event_id)), query, 'events');
    },
    async getEvent(eventId) { caller(); return { ...event(eventId) }; },
    async createEvent(body) {
      caller(true);
      if (!text(body.name) || !Number.isFinite(Date.parse(body.starts_at)) || !/(Z|[+-]\d{2}:\d{2})$/.test(body.starts_at)) fail(400, 'INVALID_REQUEST', 'Supply a name and timezone-aware date');
      if (!Number.isInteger(body.capacity) || body.capacity < 1) fail(400, 'INVALID_REQUEST', 'Capacity must be a positive whole number');
      const created: ChapterEvent = { name: body.name.trim(), starts_at: body.starts_at, capacity: body.capacity, event_id: id('event') };
      events.push(created);
      return { ...created };
    },
    async registration(eventId) {
      const { member_id } = caller(); event(eventId);
      return registration(eventId, member_id);
    },
    async joinEvent(eventId) {
      const { member_id } = caller(), selected = event(eventId);
      if (registrations.some(row => row.event_id === eventId && row.member_id === member_id)) fail(409, 'ALREADY_JOINED', 'Already registered or waitlisted');
      const count = registrations.filter(row => row.event_id === eventId && row.status === 'registered').length;
      registrations.push({ event_id: eventId, member_id, status: count < selected.capacity ? 'registered' : 'waitlist' });
      return registration(eventId, member_id);
    },
    async leaveEvent(eventId) {
      const { member_id } = caller(); event(eventId);
      const index = registrations.findIndex(row => row.event_id === eventId && row.member_id === member_id);
      if (index < 0) fail(404, 'NOT_JOINED', "You haven't joined this event");
      const [removed] = registrations.splice(index, 1);
      const promoted = removed.status === 'registered'
        ? registrations.find(row => row.event_id === eventId && row.status === 'waitlist') : undefined;
      if (promoted) promoted.status = 'registered';
      return { event_id: eventId, member_id, promoted_member_id: promoted?.member_id ?? null };
    },
    async listActiveMembers(query) {
      caller(true);
      const rows = members.filter(row => row.active).map(({ member_id, display_name, active }) => ({ member_id, display_name, active }));
      rows.sort((a, b) => a.display_name.localeCompare(b.display_name) || a.member_id.localeCompare(b.member_id));
      return page(rows, query, 'active-members');
    },
    async listAttendance(eventId, query) {
      caller(true); event(eventId);
      return page(attendance.filter(row => row.event_id === eventId), query, `attendance:${eventId}`);
    },
    async recordAttendance(eventId, memberIds) {
      caller(true); event(eventId);
      if (!Array.isArray(memberIds) || memberIds.length < 1 || memberIds.length > 100 || memberIds.some(value => typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value))) fail(400, 'INVALID_REQUEST', 'Select 1–100 active members');
      const selected = [...new Set(memberIds)];
      // Demo only: validate the whole selection before changing browser memory.
      for (const memberId of selected) {
        if (!member(memberId).active) fail(409, 'INACTIVE_MEMBER', 'Attendance can only be recorded for active members');
      }
      return selected.map(memberId => {
        const existing = attendance.find(row => row.event_id === eventId && row.member_id === memberId);
        if (existing) return { ...existing };
        const record = { event_id: eventId, member_id: memberId, recorded_at: now().toISOString() };
        attendance.push(record);
        return { ...record };
      });
    },
    async points() {
      const { member_id } = caller();
      return { member_id, total_points: attendance.filter(row => row.member_id === member_id).length };
    },
    async history(query) {
      const { member_id } = caller();
      const rows = attendance.filter(row => row.member_id === member_id)
        .map(row => ({ ...row, event_name: event(row.event_id).name }))
        .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at) || a.event_id.localeCompare(b.event_id));
      return page(rows, query, `history:${member_id}`);
    },
    async leaderboard(query) {
      caller();
      const rows = members.map(row => ({ member_id: row.member_id, display_name: row.display_name, active: row.active, total_points: attendance.filter(record => record.member_id === row.member_id).length }));
      rows.sort((a, b) => b.total_points - a.total_points || a.display_name.toLowerCase().localeCompare(b.display_name.toLowerCase()) || a.member_id.localeCompare(b.member_id));
      return page(rows, query, 'leaderboard');
    },
    async addMember(body) {
      caller(true);
      if (!text(body.display_name) || !text(body.identity_reference)) fail(400, 'INVALID_REQUEST', 'Name and identity reference are required');
      if (typeof body.email !== 'string' || !body.email.trim()) fail(400, 'INVALID_REQUEST', 'Email is required');
      if (members.some(row => row.identity_reference === body.identity_reference.trim())) fail(409, 'MEMBER_EXISTS', 'This identity is already linked');
      const created = { display_name: body.display_name.trim(), identity_reference: body.identity_reference.trim(), email: body.email.trim(), member_id: id('member'), active: true };
      members.push(created);
      return { ...created };
    },
    async inactivateMember(memberId) {
      caller(true);
      const selected = member(memberId);
      if (!selected.active) fail(409, 'ALREADY_INACTIVE', 'Member is already inactive');
      selected.active = false;
      return { member_id: memberId, active: false };
    },
  };
}
