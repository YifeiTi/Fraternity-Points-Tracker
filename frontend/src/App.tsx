import { useEffect, useState, type FormEvent } from 'react';
import { api, allPages } from './api';
import { auth, demoAccounts, mockMode } from './auth';
import type { Award, ChapterEvent, LeaderboardEntry, LeaderboardQuery, Session } from './types';

const date = (value: string) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
const data = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); return new FormData(event.currentTarget); };
const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

function History({ awards }: { awards: Award[] }) {
  return awards.length ? <div className="table-scroll"><table><thead><tr><th>Contribution</th><th>Awarded</th><th>Event</th><th className="number">Points</th></tr></thead><tbody>
    {awards.map(award => <tr key={award.award_id}><td>{award.reason}</td><td>{date(award.awarded_at)}</td><td className="muted">{award.event_id ?? 'Independent award'}</td><td className="number positive">+{award.amount}</td></tr>)}
  </tbody></table></div> : <p className="empty">No points awarded yet. Your contributions will appear here.</p>;
}

function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [selected, setSelected] = useState(demoAccounts[0].member_id);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    try { onLogin(await auth.signIn(selected)); } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <main className="login-layout"><section className="login-story"><div className="brand"><span className="brand-mark">C</span> CHAPTER</div><p className="eyebrow">Show up. Make it count.</p><h1>A stronger chapter,<br />one event at a time.</h1><p>Find your next event, track your contributions, and celebrate the people who keep your chapter moving.</p><div className="login-detail"><span>Events & attendance</span><span>Points & participation</span><span>Your chapter, together</span></div></section>
    <section className="login-card"><p className="eyebrow">Event Point Tracker</p><h2>Welcome back.</h2><p className="muted">Sign in to see what’s happening in your chapter.</p><form onSubmit={submit}>
      {mockMode && <label>Demo account<select value={selected} onChange={event => setSelected(event.target.value)}>{demoAccounts.map(account => <option key={account.member_id} value={account.member_id}>{account.display_name} · {account.role}</option>)}</select></label>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <button className="primary wide" disabled={busy}>{busy ? 'Signing in…' : mockMode ? 'Enter demo' : 'Sign in with Cognito'}</button>
    </form>{mockMode && <p className="demo-note">Demo uses fictional data in this browser tab. Refresh resets changes. No password is needed.</p>}</section></main>;
}

type Run = (operation: () => Promise<string>) => Promise<void>;

function OfficerPanel({ events, run, busy }: { events: ChapterEvent[]; run: Run; busy: boolean }) {
  const [lookup, setLookup] = useState<{ id: string; total: number; awards: Award[] } | null>(null);
  const [awardEvent, setAwardEvent] = useState('');
  const eventOptions = events.map(event => <option key={event.event_id} value={event.event_id}>{event.name}</option>);
  return <div className="officer-grid">
    <section className="panel"><h2>Create an event</h2><p className="muted">Set the date and available places.</p><form onSubmit={event => {
      const form = data(event), element = event.currentTarget;
      void run(async () => { const created = await api.createEvent({ name: value(form, 'name'), starts_at: new Date(value(form, 'starts_at')).toISOString(), capacity: Number(value(form, 'capacity')) }); element.reset(); return `Created ${created.name}.`; });
    }}><fieldset disabled={busy}><label>Event name<input name="name" required maxLength={200} placeholder="Community service morning" /></label><div className="form-row"><label>Date and time (your local time)<input type="datetime-local" name="starts_at" required /></label><label>Capacity<input type="number" name="capacity" min={1} step={1} defaultValue={20} required /></label></div><button className="primary">Create event</button></fieldset></form></section>
    <section className="panel"><h2>Record attendance</h2><p className="muted">Registered members only. Attendance does not award points.</p><form onSubmit={event => {
      const form = data(event);
      void run(async () => { await api.recordAttendance(value(form, 'event_id'), value(form, 'member_id')); return 'Attendance recorded. Points are unchanged.'; });
    }}><fieldset disabled={busy || !events.length}><label>Event<select name="event_id" required><option value="">Choose an event</option>{eventOptions}</select></label><label>Member ID<input name="member_id" required placeholder="member-casey" /></label><button className="primary">Record attendance</button></fieldset></form></section>
    <section className="panel"><h2>Award points</h2><p className="muted">One point per member per event. Independent awards may have more.</p><form onSubmit={event => {
      const form = data(event);
      void run(async () => { const award = await api.awardPoints(value(form, 'member_id'), { amount: awardEvent ? 1 : Number(value(form, 'amount')), reason: value(form, 'reason'), event_id: awardEvent || null }); return `Awarded ${award.amount} point${award.amount === 1 ? '' : 's'}.`; });
    }}><fieldset disabled={busy}><label>Member ID<input name="member_id" required placeholder="member-jordan" /></label><label>Event<select value={awardEvent} onChange={event => setAwardEvent(event.target.value)}><option value="">Independent award (no event)</option>{eventOptions}</select></label><div className="form-row"><label>Points{awardEvent ? <input value="1" readOnly aria-label="Points" /> : <input name="amount" type="number" min={1} step={1} defaultValue={1} required />}</label><label>Reason<input name="reason" required maxLength={200} placeholder="Chapter service" /></label></div><button className="primary">Award points</button></fieldset></form></section>
    <section className="panel"><h2>Member lookup</h2><p className="muted">View any member’s total and award history, including inactive members.</p><form onSubmit={event => {
      const form = data(event), id = value(form, 'member_id'); setLookup(null);
      void run(async () => { const [points, awards] = await Promise.all([api.points(id), allPages(query => api.history(id, query))]); setLookup({ id, total: points.total_points, awards }); return 'Member history loaded.'; });
    }}><fieldset disabled={busy}><label>Member ID<input name="member_id" required placeholder="member-jordan" /></label><button className="secondary">View member</button></fieldset></form>{lookup && <div className="lookup-result"><h3>{lookup.id} · {lookup.total} points</h3><History awards={lookup.awards} /></div>}</section>
    <section className="panel"><h2>Add a member</h2><p className="muted">Link an existing account to a chapter record.</p><form onSubmit={event => {
      const form = data(event), element = event.currentTarget;
      void run(async () => { const member = await api.addMember({ display_name: value(form, 'display_name'), identity_reference: value(form, 'identity_reference') }); element.reset(); return `Added ${member.display_name}. Member ID: ${member.member_id}`; });
    }}><fieldset disabled={busy}><label>Display name<input name="display_name" required maxLength={200} /></label><label>Existing account reference<input name="identity_reference" required maxLength={200} /></label><button className="secondary">Add member</button></fieldset></form></section>
    <section className="panel"><h2>Inactivate a member</h2><p className="muted">Removes signups and promotes waiting members. Award history stays available.</p><form onSubmit={event => {
      const form = data(event);
      void run(async () => { const result = await api.inactivateMember(value(form, 'member_id')); return `Member inactive. Removed ${result.removed_registrations} registration(s) and ${result.removed_waitlist_entries} waitlist entry/entries; promoted ${result.promotions} member(s).`; });
    }}><fieldset disabled={busy}><label>Member ID<input name="member_id" required placeholder="member-casey" /></label><label className="checkbox"><input type="checkbox" required /> I intend to remove this member’s event signups.</label><button className="danger-button">Inactivate member</button></fieldset></form></section>
  </div>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(auth.getSession());
  const [page, setPage] = useState('Overview');
  const [refresh, setRefresh] = useState(0);
  const [events, setEvents] = useState<ChapterEvent[]>([]);
  const [history, setHistory] = useState<Award[]>([]);
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [points, setPoints] = useState(0);
  const [scope, setScope] = useState<'all_time' | 'semester'>('all_time');
  const [term, setTerm] = useState<'winter' | 'spring'>('winter');
  const [year, setYear] = useState(new Date().getFullYear());
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session) return;
    let cancelled = false; setLoading(true); setError('');
    const filter: LeaderboardQuery = scope === 'semester' ? { scope, term, year } : { scope };
    Promise.all([api.points(), allPages(query => api.listEvents(query)), allPages(query => api.history(undefined, query)), allPages(query => api.leaderboard({ ...filter, ...query }))])
      .then(([total, eventList, awards, rankings]) => { if (!cancelled) { setPoints(total.total_points); setEvents(eventList); setHistory(awards); setBoard(rankings); } })
      .catch(error => { if (!cancelled) { setError(message(error)); setBoard([]); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session, refresh, scope, term, year]);

  const run: Run = async operation => {
    setBusy(true); setError(''); setNotice('');
    try { setNotice(await operation()); setRefresh(current => current + 1); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  };
  if (!session) return <Login onLogin={session => { setSession(session); setPage('Overview'); setNotice(''); setError(''); }} />;
  const tabs = ['Overview', 'Events', 'Point history', 'Leaderboard', ...(session.role === 'officer' ? ['Officer tools'] : [])];
  const joined = events.filter(event => event.registration_status === 'registered').length;
  const waiting = events.filter(event => event.registration_status === 'waitlisted').length;
  const displayEvents = page === 'Overview' ? events.slice(0, 3) : events;

  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark">C</span> CHAPTER</div><p className="sidebar-label">Your chapter space</p><nav aria-label="Main navigation">{tabs.map(tab => <button key={tab} aria-current={page === tab ? 'page' : undefined} className={page === tab ? 'nav-item selected' : 'nav-item'} onClick={() => setPage(tab)}>{tab}</button>)}</nav><div className="sidebar-bottom"><p>Participation builds<br /><strong>belonging.</strong></p><span>Event Point Tracker</span></div></aside>
    <div className="workspace"><header className="topbar"><span>{page}</span><div className="account"><span className="avatar">{session.display_name.split(' ').map(name => name[0]).join('')}</span><div><strong>{session.display_name}</strong><small>{session.role}</small></div><button className="text-button" onClick={() => void auth.signOut().then(() => { setSession(null); setEvents([]); setHistory([]); setBoard([]); setPoints(0); })}>Sign out</button></div></header>
      <main className="content">{mockMode && <div className="demo-banner"><strong>Demo workspace</strong><span>Fictional data · changes reset on refresh</span></div>}
        <div className="page-heading"><div><p className="eyebrow">{page === 'Overview' ? 'Your participation, at a glance' : 'Event Point Tracker'}</p><h1>{page === 'Overview' ? `Welcome back, ${session.display_name.split(' ')[0]}.` : page}</h1><p className="muted">{page === 'Overview' ? 'Every contribution makes your chapter stronger.' : page === 'Events' ? 'Find a place to show up. Full events have a first-in, first-out waitlist.' : page === 'Point history' ? 'A record of the points officers have awarded you.' : page === 'Leaderboard' ? 'Recognizing contributions across the chapter.' : 'Keep events, attendance, and member contributions up to date.'}</p></div><button className="secondary" disabled={loading || busy} onClick={() => setRefresh(current => current + 1)}>Refresh</button></div>
        {notice && <div className="notice" role="status">{notice}</div>}{error && <div className="notice error" role="alert">{error}</div>}{loading && <p role="status" className="muted">Loading chapter activity…</p>}
        {page === 'Overview' && <div className="stats"><section className="stat featured"><span>All-time points</span><strong>{points}</strong><small>Your contributions, recognized</small></section><section className="stat"><span>Registered events</span><strong>{joined}</strong><small>Places reserved for you</small></section><section className="stat"><span>On the waitlist</span><strong>{waiting}</strong><small>You move up automatically</small></section></div>}
        {(page === 'Overview' || page === 'Events') && <section className="panel"><div className="section-heading"><h2>{page === 'Overview' ? 'Coming up in your chapter' : 'Chapter events'}</h2>{page === 'Overview' && <button className="text-button" onClick={() => setPage('Events')}>View all events</button>}</div>{!events.length && !loading && <p className="empty">No events yet. An officer can create the first one.</p>}<div className="event-list">{displayEvents.map(event => <article className="event-row" key={event.event_id}><div className="event-date"><strong>{new Date(event.starts_at).getDate()}</strong><span>{new Date(event.starts_at).toLocaleString('en-US', { month: 'short' })}</span></div><div className="event-info"><h3>{event.name}</h3><p>{date(event.starts_at)}</p><small>{event.registered_count}/{event.capacity} registered · {event.waitlist_count} waiting</small></div><div className="event-action">{event.registration_status && <span className={`badge ${event.registration_status}`}>{event.registration_status}</span>}<button disabled={busy || loading} className={event.registration_status ? 'secondary' : 'primary'} onClick={() => void run(async () => {
          if (event.registration_status) { const result = await api.leaveEvent(event.event_id); return result.promotion_occurred ? 'You left the event. The next waiting member was promoted.' : 'You left the event.'; }
          const result = await api.joinEvent(event.event_id); return result.status === 'waitlisted' ? 'You’re on the waitlist. You’ll move up when a place opens.' : 'Your place is reserved.';
        })}>{event.registration_status ? 'Leave event' : event.registered_count >= event.capacity ? 'Join waitlist' : 'Join event'}</button></div></article>)}</div></section>}
        {(page === 'Point history' || page === 'Overview') && <section className="panel"><div className="section-heading"><h2>{page === 'Overview' ? 'Recent contributions' : `Your awards · ${points} points`}</h2>{page === 'Overview' && <button className="text-button" onClick={() => setPage('Point history')}>View history</button>}</div><History awards={page === 'Overview' ? history.slice(0, 4) : history} /></section>}
        {page === 'Leaderboard' && <section className="panel"><div className="filters"><label>View<select value={scope} onChange={event => setScope(event.target.value as typeof scope)}><option value="all_time">All-time</option><option value="semester">Semester</option></select></label>{scope === 'semester' && <><label>Semester<select value={term} onChange={event => setTerm(event.target.value as typeof term)}><option value="winter">Winter · Aug 20–Dec 15</option><option value="spring">Spring · Jan 6–Apr 30</option></select></label><label>Year<input type="number" min={1900} max={9999} value={year} onChange={event => setYear(Number(event.target.value))} /></label></>}</div><p className="muted">{scope === 'semester' ? 'Counted by award date in Eastern time. Both boundary dates are included.' : 'All points across every semester.'} Inactive members remain visible; ties are alphabetical.</p><div className="table-scroll"><table><thead><tr><th>Position</th><th>Member</th><th>Status</th><th className="number">Points</th></tr></thead><tbody>{board.map((member, index) => <tr className={member.member_id === session.member_id ? 'your-row' : ''} key={member.member_id}><td className="rank">{index + 1}</td><td><strong>{member.display_name}{member.member_id === session.member_id ? ' (you)' : ''}</strong><small className="member-id">{member.member_id}</small></td><td><span className="badge">{member.active ? 'Active' : 'Inactive'}</span></td><td className="number"><strong>{member.total_points}</strong></td></tr>)}</tbody></table></div>{!board.length && !loading && <p className="empty">No leaderboard entries available.</p>}</section>}
        {page === 'Officer tools' && session.role === 'officer' && <OfficerPanel events={events} run={run} busy={busy || loading} />}
        <footer>Chapter participation, thoughtfully tracked.</footer>
      </main></div></div>;
}
