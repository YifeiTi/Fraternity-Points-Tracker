export type Role = 'member' | 'officer';
export type Registration = 'registered' | 'waitlisted';
export interface Session { member_id: string; display_name: string; role: Role }
export interface Page<T> { items: T[]; next_cursor: string | null }
export interface PageQuery { limit?: number; cursor?: string }
export interface EventInput { name: string; starts_at: string; capacity: number }
export interface ChapterEvent extends EventInput {
  event_id: string; registered_count: number; waitlist_count: number;
  registration_status: Registration | null;
}
export interface AwardInput { amount: number; reason: string; event_id?: string | null }
export interface Award extends AwardInput { award_id: string; member_id: string; awarded_at: string; event_id: string | null }
export interface MemberInput { identity_reference: string; display_name: string }
export interface Member extends MemberInput { member_id: string; active: boolean }
export interface Points { member_id: string; total_points: number }
export interface LeaderboardEntry extends Points { display_name: string; active: boolean }
export interface LeaderboardQuery extends PageQuery { scope: 'all_time' | 'semester'; term?: 'winter' | 'spring'; year?: number }
export interface Attendance { event_id: string; member_id: string; recorded_at: string }
export interface Inactivation { member_id: string; active: false; removed_registrations: number; removed_waitlist_entries: number; promotions: number }
export interface TrackerApi {
  listEvents(query?: PageQuery): Promise<Page<ChapterEvent>>;
  getEvent(id: string): Promise<ChapterEvent>;
  createEvent(body: EventInput): Promise<ChapterEvent>;
  joinEvent(id: string): Promise<{ event_id: string; status: Registration }>;
  leaveEvent(id: string): Promise<{ event_id: string; status: 'removed'; promotion_occurred: boolean }>;
  recordAttendance(id: string, memberId: string): Promise<Attendance>;
  awardPoints(memberId: string, body: AwardInput): Promise<Award>;
  points(memberId?: string): Promise<Points>;
  history(memberId?: string, query?: PageQuery): Promise<Page<Award>>;
  leaderboard(query: LeaderboardQuery): Promise<Page<LeaderboardEntry>>;
  addMember(body: MemberInput): Promise<Member>;
  inactivateMember(id: string): Promise<Inactivation>;
}
