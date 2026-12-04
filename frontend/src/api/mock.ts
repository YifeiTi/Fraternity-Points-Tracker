/** Browser-memory demo behavior only. This is not a DynamoDB schema or backend. */
import type { Attendance, Award, ChapterEvent, EventInput, Member, Page, PageQuery, Session, TrackerApi } from '../types';
import { ApiError } from './http';

type DemoEvent = EventInput & { event_id: string; registered: string[]; waiting: string[] };
const fail = (status: number, code: string, message: string): never => { throw new ApiError(status, code, message); };
const text = (value: string) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 200;

export function inSemester(iso: string, term: 'winter' | 'spring', year: number): boolean {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
  const part = (name: string) => Number(parts.find(item => item.type === name)?.value);
  const day = part('month') * 100 + part('day');
  return part('year') === year && (term === 'winter' ? day >= 820 && day <= 1215 : day >= 106 && day <= 430);
}

export function createMockApi(getSession: () => Session | null, now = () => new Date()): TrackerApi {
  const year = now().getFullYear();
  const members: Member[] = [
    { member_id: 'officer-alex', display_name: 'Alex Rivera', identity_reference: 'demo-alex', active: true },
    { member_id: 'member-jordan', display_name: 'Jordan Lee', identity_reference: 'demo-jordan', active: true },
    { member_id: 'member-casey', display_name: 'Casey Morgan', identity_reference: 'demo-casey', active: true },
    { member_id: 'member-taylor', display_name: 'Taylor Brooks', identity_reference: 'demo-taylor', active: true },
    { member_id: 'member-sam', display_name: 'Sam Chen', identity_reference: 'demo-sam', active: false },
  ];
  const events: DemoEvent[] = [
    { event_id: 'event-service', name: 'Community service morning', starts_at: new Date(now().getTime() + 2 * 86400000).toISOString(), capacity: 2, registered: ['member-casey', 'member-taylor'], waiting: [] },
    { event_id: 'event-chapter', name: 'Weekly chapter meeting', starts_at: new Date(now().getTime() + 4 * 86400000).toISOString(), capacity: 30, registered: ['member-jordan', 'member-casey'], waiting: [] },
    { event_id: 'event-study', name: 'Study night', starts_at: new Date(now().getTime() + 6 * 86400000).toISOString(), capacity: 12, registered: [], waiting: [] },
  ];
  const awards: Award[] = members.flatMap((member, index) => [
    { award_id: `award-winter-${index}`, member_id: member.member_id, amount: [12, 10, 12, 8, 6][index], reason: 'Chapter service contributions', event_id: null, awarded_at: `${year}-10-04T16:00:00Z` },
    { award_id: `award-spring-${index}`, member_id: member.member_id, amount: [8, 7, 8, 5, 4][index], reason: 'Spring chapter contributions', event_id: null, awarded_at: `${year}-02-10T16:00:00Z` },
  ]);
  const attendance: Attendance[] = [];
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
  function target(memberId = 'me') {
    const session = caller(memberId !== 'me');
    return member(memberId === 'me' ? session.member_id : memberId).member_id;
  }
  function visible(item: DemoEvent): ChapterEvent {
    const session = caller();
    return { event_id: item.event_id, name: item.name, starts_at: item.starts_at, capacity: item.capacity,
      registered_count: item.registered.length, waitlist_count: item.waiting.length,
      registration_status: item.registered.includes(session.member_id) ? 'registered' : item.waiting.includes(session.member_id) ? 'waitlisted' : null };
  }
  function promote(item: DemoEvent): number {
    let count = 0;
    while (item.registered.length < item.capacity && item.waiting.length) {
      const next = item.waiting.shift()!;
      if (member(next).active) { item.registered.push(next); count++; }
    }
    return count;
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
      return page([...events].sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.event_id.localeCompare(b.event_id)).map(visible), query, 'events');
    },
    async getEvent(eventId) { caller(); return visible(event(eventId)); },
    async createEvent(body) {
      caller(true);
      if (!text(body.name) || !Number.isInteger(body.capacity) || body.capacity < 1 || !Number.isFinite(Date.parse(body.starts_at)) || !/(Z|[+-]\d{2}:\d{2})$/.test(body.starts_at)) fail(400, 'INVALID_REQUEST', 'Supply a name, timezone-aware date, and positive capacity');
      const created: DemoEvent = { ...body, name: body.name.trim(), event_id: id('event'), registered: [], waiting: [] };
      events.push(created);
      return visible(created);
    },
    async joinEvent(eventId) {
      const session = caller(), item = event(eventId);
      if (item.registered.includes(session.member_id) || item.waiting.includes(session.member_id)) fail(409, 'ALREADY_JOINED', 'You already joined this event');
      const status = item.registered.length < item.capacity ? 'registered' : 'waitlisted';
      (status === 'registered' ? item.registered : item.waiting).push(session.member_id);
      return { event_id: eventId, status };
    },
    async leaveEvent(eventId) {
      const session = caller(), item = event(eventId);
      const registered = item.registered.includes(session.member_id);
      if (!registered && !item.waiting.includes(session.member_id)) fail(409, 'NOT_JOINED', 'You have not joined this event');
      item.registered = item.registered.filter(value => value !== session.member_id);
      item.waiting = item.waiting.filter(value => value !== session.member_id);
      return { event_id: eventId, status: 'removed', promotion_occurred: registered && promote(item) > 0 };
    },
    async recordAttendance(eventId, memberId) {
      caller(true); member(memberId);
      const item = event(eventId);
      if (!item.registered.includes(memberId)) fail(409, 'NOT_REGISTERED', 'Only registered members can attend; no walk-ins');
      if (attendance.some(row => row.event_id === eventId && row.member_id === memberId)) fail(409, 'ALREADY_RECORDED', 'Attendance already recorded');
      const record = { event_id: eventId, member_id: memberId, recorded_at: now().toISOString() };
      attendance.push(record);
      return { ...record };
    },
    async awardPoints(memberId, body) {
      caller(true);
      if (!Number.isInteger(body.amount) || body.amount < 1 || !text(body.reason) || (body.event_id != null && body.amount !== 1)) fail(400, 'INVALID_REQUEST', 'Use positive whole points; event awards must be exactly 1');
      if (!member(memberId).active) fail(409, 'INACTIVE_MEMBER', 'Cannot award points to an inactive member');
      if (body.event_id != null) {
        event(body.event_id);
        if (awards.some(row => row.member_id === memberId && row.event_id === body.event_id)) fail(409, 'ALREADY_AWARDED', 'Member already received this event point');
      }
      const award = { ...body, reason: body.reason.trim(), event_id: body.event_id ?? null, member_id: memberId, award_id: id('award'), awarded_at: now().toISOString() };
      awards.push(award);
      return { ...award };
    },
    async points(memberId) {
      const member_id = target(memberId);
      return { member_id, total_points: awards.filter(row => row.member_id === member_id).reduce((sum, row) => sum + row.amount, 0) };
    },
    async history(memberId, query) {
      const member_id = target(memberId);
      return page(awards.filter(row => row.member_id === member_id).sort((a, b) => b.awarded_at.localeCompare(a.awarded_at) || a.award_id.localeCompare(b.award_id)), query, `history:${member_id}`);
    },
    async leaderboard(query) {
      caller();
      if (!['all_time', 'semester'].includes(query.scope) || (query.scope === 'semester' && (!['winter', 'spring'].includes(query.term ?? '') || !Number.isInteger(query.year) || query.year! < 1900 || query.year! > 9999)) || (query.scope === 'all_time' && (query.term !== undefined || query.year !== undefined))) fail(400, 'INVALID_REQUEST', 'Choose a valid scope, semester, and year');
      const filtered = awards.filter(row => query.scope === 'all_time' || inSemester(row.awarded_at, query.term!, query.year!));
      const rows = members.map(row => ({ member_id: row.member_id, display_name: row.display_name, active: row.active, total_points: filtered.filter(award => award.member_id === row.member_id).reduce((sum, award) => sum + award.amount, 0) }));
      rows.sort((a, b) => b.total_points - a.total_points || a.display_name.toLowerCase().localeCompare(b.display_name.toLowerCase()) || a.member_id.localeCompare(b.member_id));
      return page(rows, query, `leaderboard:${query.scope}:${query.term ?? ''}:${query.year ?? ''}`);
    },
    async addMember(body) {
      caller(true);
      if (!text(body.display_name) || !text(body.identity_reference)) fail(400, 'INVALID_REQUEST', 'Name and identity reference are required');
      if (members.some(row => row.identity_reference === body.identity_reference.trim())) fail(409, 'MEMBER_EXISTS', 'This identity is already linked');
      const created = { display_name: body.display_name.trim(), identity_reference: body.identity_reference.trim(), member_id: id('member'), active: true };
      members.push(created);
      return { ...created };
    },
    async inactivateMember(memberId) {
      caller(true);
      const selected = member(memberId);
      if (!selected.active) fail(409, 'ALREADY_INACTIVE', 'Member is already inactive');
      selected.active = false;
      let removed_registrations = 0, removed_waitlist_entries = 0, promotions = 0;
      for (const item of events) {
        const registered = item.registered.includes(memberId);
        if (registered) removed_registrations++;
        if (item.waiting.includes(memberId)) removed_waitlist_entries++;
        item.registered = item.registered.filter(value => value !== memberId);
        item.waiting = item.waiting.filter(value => value !== memberId);
        if (registered) promotions += promote(item);
      }
      return { member_id: memberId, active: false, removed_registrations, removed_waitlist_entries, promotions };
    },
  };
}
