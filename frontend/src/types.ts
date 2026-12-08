export type Role = 'member' | 'officer';
export interface Session { member_id: string; display_name: string; role: Role }
export interface Page<T> { items: T[]; next_cursor: string | null }
export interface PageQuery { limit?: number; cursor?: string }
export interface EventInput { name: string; starts_at: string }
export type EventCreate = EventInput;
export interface ChapterEvent extends EventInput {
  event_id: string; attendance_count: number; checked_in: boolean;
}
export interface AwardInput { amount: number; reason: string; event_id?: string | null }
export interface Award extends AwardInput { award_id: string; member_id: string; awarded_at: string; event_id: string | null }
export interface MemberInput { identity_reference: string; display_name: string }
export interface Member extends MemberInput { member_id: string; active: boolean }
export interface AttendanceMember { member_id: string; display_name: string; active: boolean }
export interface Points { member_id: string; total_points: number }
export interface LeaderboardEntry extends Points { display_name: string; active: boolean }
export interface LeaderboardQuery extends PageQuery { scope: 'all_time' | 'semester'; term?: 'winter' | 'spring'; year?: number }
export interface Attendance { event_id: string; member_id: string; recorded_at: string }
export interface Inactivation { member_id: string; active: false }
export interface TrackerApi {
  listEvents(query?: PageQuery): Promise<Page<ChapterEvent>>;
  getEvent(id: string): Promise<ChapterEvent>;
  createEvent(body: EventCreate): Promise<ChapterEvent>;
  listActiveMembers(query?: PageQuery): Promise<Page<AttendanceMember>>;
  listAttendance(id: string, query?: PageQuery): Promise<Page<Attendance>>;
  recordAttendance(id: string, memberIds: string[]): Promise<Attendance[]>;
  awardPoints(memberId: string, body: AwardInput): Promise<Award>;
  points(memberId?: string): Promise<Points>;
  history(memberId?: string, query?: PageQuery): Promise<Page<Award>>;
  leaderboard(query: LeaderboardQuery): Promise<Page<LeaderboardEntry>>;
  addMember(body: MemberInput): Promise<Member>;
  inactivateMember(id: string): Promise<Inactivation>;
}
