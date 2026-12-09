import { useEffect, useState, type FormEvent } from 'react';
import { api, allPages } from './api';
import type { Attendance, AttendanceMember, ChapterEvent } from './types';

export type Run = (operation: () => Promise<string>) => Promise<void>;

export default function AttendancePanel({ events, revision, run, busy }: {
  events: ChapterEvent[]; revision: number; run: Run; busy: boolean;
}) {
  const [choice, setChoice] = useState('');
  const eventId = choice || events[0]?.event_id || '';
  const [members, setMembers] = useState<AttendanceMember[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadedEvent, setLoadedEvent] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setSelected(new Set()); setMembers([]); setAttendance([]); setLoadedEvent(''); setError('');
    if (!eventId) return;
    setLoading(true);
    Promise.all([
      allPages(query => api.listActiveMembers(query)),
      allPages(query => api.listAttendance(eventId, query)),
    ]).then(([roster, records]) => {
      if (!cancelled) { setMembers(roster.filter(member => member.active)); setAttendance(records); setLoadedEvent(eventId); }
    }).catch(error => {
      if (!cancelled) setError(error instanceof Error ? error.message : 'Could not load attendance.');
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [eventId, revision]);

  const recorded = new Set(attendance.map(record => record.member_id));
  const unavailable = busy || loading || loadedEvent !== eventId;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (unavailable || !selected.size) return;
    const ids = [...selected];
    void run(async () => {
      await api.recordAttendance(eventId, ids);
      setSelected(new Set());
      return `Attendance recorded for ${ids.length} member${ids.length === 1 ? '' : 's'}. Each recorded attendance counts as one point.`;
    });
  }

  return <section className="panel"><h2>Record attendance</h2>
    <p className="muted">Choose an event and select the active members who attended. Each member receives one point for attending this event. Existing attendance stays recorded and counts only once.</p>
    {!events.length ? <p className="empty">Create an event first.</p> : <form onSubmit={submit}>
      <label>Attendance event<select value={eventId} disabled={busy} onChange={event => setChoice(event.target.value)}>
        {events.map(event => <option key={event.event_id} value={event.event_id}>{event.name}</option>)}
      </select></label>
      {loading && <p role="status">Loading active members and attendance…</p>}
      {error && <p className="notice error" role="alert">{error} Use Refresh to try again.</p>}
      <fieldset disabled={unavailable}><legend>Active members</legend>
        <div className="attendance-roster">{members.map(member => <label className="checkbox" key={member.member_id}>
          <input type="checkbox" checked={recorded.has(member.member_id) || selected.has(member.member_id)}
            disabled={recorded.has(member.member_id) || (!selected.has(member.member_id) && selected.size >= 100)}
            onChange={event => { const checked = event.target.checked; setSelected(current => {
              const next = new Set(current); if (checked) next.add(member.member_id); else next.delete(member.member_id); return next;
            }); }} />
          <span>{member.display_name}<small className="member-id">{member.member_id}</small></span>
          {recorded.has(member.member_id) && <span className="badge checked-in">Recorded</span>}
        </label>)}</div>
        {!loading && !error && loadedEvent === eventId && !members.length && <p className="empty">No active members available.</p>}
        <p className="muted">{attendance.length} already recorded · {selected.size} selected. Select up to 100 at a time.</p>
        <button className="primary" disabled={!selected.size}>Record selected attendance</button>
      </fieldset>
    </form>}
  </section>;
}
