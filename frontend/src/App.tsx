import { useEffect, useState, type FormEvent } from 'react';
import { api, allPages } from './api';
import { auth, demoAccounts, mockMode, restoreSession } from './auth';
import AttendancePanel, { type Run } from './AttendancePanel';
import EventRegistration from './EventRegistration';
import type { AttendanceHistory, ChapterEvent, LeaderboardEntry, Session } from './types';

const date = (value: string) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
const data = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); return new FormData(event.currentTarget); };
const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

function History({ records }: { records: AttendanceHistory[] }) {
  return records.length ? <div className="table-scroll"><table><thead><tr><th>Event</th><th>Attendance recorded</th><th className="number">Points</th></tr></thead><tbody>
    {records.map(record => <tr key={`${record.event_id}:${record.member_id}`}><td>{record.event_name}</td><td>{date(record.recorded_at)}</td><td className="number positive">+1</td></tr>)}
  </tbody></table></div> : <p className="empty">No attendance recorded yet. Each event you attend earns one point when an officer records it.</p>;
}

function Login({ onLogin, initialError = '' }: { onLogin: (session: Session) => void; initialError?: string }) {
  const [selected, setSelected] = useState(demoAccounts[0].member_id);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    try { const signedIn = await auth.signIn(selected); if (signedIn) onLogin(signedIn); } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <main className="login-layout"><section className="login-story"><div className="brand"><span className="brand-mark">C</span> CHAPTER</div><p className="eyebrow">Show up. Make it count.</p><h1>A stronger chapter,<br />one event at a time.</h1><p>Find your next event, track your contributions, and celebrate the people who keep your chapter moving.</p><div className="login-detail"><span>Events & attendance</span><span>Points & participation</span><span>Your chapter, together</span></div></section>
    <section className="login-card"><p className="eyebrow">Event Point Tracker</p><h2>Welcome back.</h2><p className="muted">Sign in to see what’s happening in your chapter.</p><form onSubmit={submit}>
      {mockMode && <label>Demo account<select value={selected} onChange={event => setSelected(event.target.value)}>{demoAccounts.map(account => <option key={account.member_id} value={account.member_id}>{account.display_name} · {account.role}</option>)}</select></label>}
      {(error || initialError) && <p className="notice error" role="alert">{error || initialError}</p>}
      <button className="primary wide" disabled={busy}>{busy ? 'Signing in…' : mockMode ? 'Enter demo' : 'Sign in with Cognito'}</button>
    </form>{mockMode && <p className="demo-note">Demo uses fictional data in this browser tab. Refresh resets changes. No password is needed.</p>}</section></main>;
}

function OfficerPanel({ events, revision, run, busy }: { events: ChapterEvent[]; revision: number; run: Run; busy: boolean }) {
  return <div className="officer-grid">
    <section className="panel"><h2>Create an event</h2><p className="muted">Set the event name, date, and capacity.</p><form onSubmit={event => {
      const form = data(event), element = event.currentTarget;
      void run(async () => { const created = await api.createEvent({ name: value(form, 'name'), starts_at: new Date(value(form, 'starts_at')).toISOString(), capacity: Number(value(form, 'capacity')) }); element.reset(); return `Created ${created.name}.`; });
    }}><fieldset disabled={busy}><label>Event name<input name="name" required maxLength={200} placeholder="Community service morning" /></label><div className="form-row"><label>Date and time (your local time)<input type="datetime-local" name="starts_at" required /></label><label>Capacity<input type="number" name="capacity" min={1} step={1} defaultValue={2} required /></label></div><button className="primary">Create event</button></fieldset></form></section>
    <AttendancePanel events={events} revision={revision} run={run} busy={busy} />
    <section className="panel"><h2>Add a member</h2><p className="muted">Link an existing account to a chapter record.</p><form onSubmit={event => {
      const form = data(event), element = event.currentTarget;
      void run(async () => { const member = await api.addMember({ display_name: value(form, 'display_name'), identity_reference: value(form, 'identity_reference'), email: value(form, 'email') }); element.reset(); return `Added ${member.display_name}. Member ID: ${member.member_id}`; });
    }}><fieldset disabled={busy}><label>Display name<input name="display_name" required maxLength={200} /></label><label>Existing account reference<input name="identity_reference" required maxLength={200} /></label><label>Email<input name="email" type="email" autoComplete="email" required /></label><button className="secondary">Add member</button></fieldset></form></section>
    <section className="panel"><h2>Inactivate a member</h2><p className="muted">Removes the member from future attendance selection. Attendance history and earned points stay available.</p><form onSubmit={event => {
      const form = data(event);
      void run(async () => { await api.inactivateMember(value(form, 'member_id')); return 'Member inactive. Existing attendance and points are preserved.'; });
    }}><fieldset disabled={busy}><label>Member ID<input name="member_id" required placeholder="member-casey" /></label><label className="checkbox"><input type="checkbox" required /> I intend to inactivate this member.</label><button className="danger-button">Inactivate member</button></fieldset></form></section>
  </div>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(auth.getSession());
  const [authReady, setAuthReady] = useState(mockMode);
  const [authError, setAuthError] = useState('');
  const [page, setPage] = useState('Events');
  const [refresh, setRefresh] = useState(0);
  const [events, setEvents] = useState<ChapterEvent[]>([]);
  const [history, setHistory] = useState<AttendanceHistory[]>([]);
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [points, setPoints] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (mockMode) return;
    let cancelled = false;
    restoreSession().then(restored => { if (!cancelled) setSession(restored); })
      .catch(error => { if (!cancelled) setAuthError(message(error)); })
      .finally(() => { if (!cancelled) setAuthReady(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!session) return;
    let cancelled = false; setLoading(true); setError('');
    Promise.all([api.points(), allPages(query => api.listEvents(query)), allPages(query => api.history(query)), allPages(query => api.leaderboard(query))])
      .then(([total, eventList, records, rankings]) => { if (!cancelled) { setPoints(total.total_points); setEvents(eventList); setHistory(records); setBoard(rankings); } })
      .catch(error => { if (!cancelled) { setError(message(error)); setBoard([]); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session, refresh]);

  const run: Run = async operation => {
    setBusy(true); setError(''); setNotice('');
    try { setNotice(await operation()); setRefresh(current => current + 1); }
    catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  };
  async function signOut() {
    setBusy(true); setError('');
    try {
      await auth.signOut();
      setSession(null); setEvents([]); setHistory([]); setBoard([]); setPoints(0);
      setAuthError(''); setNotice(''); setPage('Events');
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }
  async function refreshEvent(eventId: string) {
    const updated = await api.getEvent(eventId);
    setEvents(current => current.map(event => event.event_id === eventId ? updated : event));
  }
  if (!authReady) return <main className="login-layout"><section className="login-card"><p role="status">Restoring your session…</p></section></main>;
  if (!session) return <Login initialError={authError} onLogin={session => { setSession(session); setPage('Events'); setNotice(''); setError(''); setAuthError(''); }} />;
  const tabs = ['Events', 'Point history', 'Leaderboard', ...(session.role === 'officer' ? ['Officer tools'] : [])];

  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark">C</span> CHAPTER</div><p className="sidebar-label">Your chapter space</p><nav aria-label="Main navigation">{tabs.map(tab => <button key={tab} aria-current={page === tab ? 'page' : undefined} className={page === tab ? 'nav-item selected' : 'nav-item'} onClick={() => setPage(tab)}>{tab}</button>)}</nav><div className="sidebar-bottom"><p>Participation builds<br /><strong>belonging.</strong></p><span>Event Point Tracker</span></div></aside>
    <div className="workspace"><header className="topbar"><span>{page}</span><div className="account"><span className="avatar">{session.display_name.split(' ').map(name => name[0]).join('')}</span><div><strong>{session.display_name}</strong><small>{session.role}</small></div><button className="text-button" disabled={busy} onClick={() => void signOut()}>Sign out</button></div></header>
      <main className="content">{mockMode && <div className="demo-banner"><strong>Demo workspace</strong><span>Fictional data · changes reset on refresh</span></div>}
        <div className="page-heading"><div><p className="eyebrow">Event Point Tracker</p><h1>{page}</h1><p className="muted">{page === 'Events' ? 'Chapter events and their capacity.' : page === 'Point history' ? 'One point for every event an officer records you attending.' : page === 'Leaderboard' ? 'Chapter participation ranked by total points.' : 'Create events, record attendance, and manage membership.'}</p></div><button className="secondary" disabled={loading || busy} onClick={() => setRefresh(current => current + 1)}>Refresh</button></div>
        {notice && <div className="notice" role="status">{notice}</div>}{error && <div className="notice error" role="alert">{error}</div>}{loading && <p role="status" className="muted">Loading chapter activity…</p>}
        {page === 'Events' && <section className="panel"><h2>Chapter events</h2>{!events.length && !loading && <p className="empty">No events yet. An officer can create the first one.</p>}<div className="event-list">{events.map(event => <article className="event-row" key={event.event_id}><div className="event-date"><strong>{new Date(event.starts_at).getDate()}</strong><span>{new Date(event.starts_at).toLocaleString('en-US', { month: 'short' })}</span></div><div className="event-info"><h3>{event.name}</h3><p>{date(event.starts_at)}</p><small>Capacity: {event.capacity}</small></div><EventRegistration event={event} revision={refresh} run={run} busy={busy || loading} onPromotion={refreshEvent} /></article>)}</div></section>}
        {page === 'Point history' && <section className="panel"><h2>Your attendance · {points} points</h2><History records={history} /></section>}
        {page === 'Leaderboard' && <section className="panel"><p className="muted">One point per recorded event attendance. Ties are alphabetical.</p><div className="table-scroll"><table><thead><tr><th>Position</th><th>Member</th><th>Status</th><th className="number">Points</th></tr></thead><tbody>{board.map((member, index) => <tr className={member.member_id === session.member_id ? 'your-row' : ''} key={member.member_id}><td className="rank">{index + 1}</td><td><strong>{member.display_name}{member.member_id === session.member_id ? ' (you)' : ''}</strong><small className="member-id">{member.member_id}</small></td><td><span className="badge">{member.active ? 'Active' : 'Inactive'}</span></td><td className="number"><strong>{member.total_points}</strong></td></tr>)}</tbody></table></div>{!board.length && !loading && <p className="empty">No leaderboard entries available.</p>}</section>}
        {page === 'Officer tools' && session.role === 'officer' && <OfficerPanel events={events} revision={refresh} run={run} busy={busy || loading} />}
        <footer>Chapter participation, thoughtfully tracked.</footer>
      </main></div></div>;
}
