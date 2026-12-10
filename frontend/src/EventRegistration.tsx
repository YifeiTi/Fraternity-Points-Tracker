import { useEffect, useState } from 'react';
import { api } from './api';
import type { Run } from './AttendancePanel';
import type { ChapterEvent, Leave, Registration } from './types';

export default function EventRegistration({ event, revision, run, busy, onPromotion }: {
  event: ChapterEvent; revision: number; run: Run; busy: boolean;
  onPromotion: (eventId: string) => Promise<void>;
}) {
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setRegistration(null); setLoading(true); setError('');
    api.registration(event.event_id).then(current => {
      if (!cancelled) setRegistration(current);
    }).catch(error => {
      if (!cancelled) setError(error instanceof Error ? error.message : 'Could not load registration.');
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [event.event_id, revision, retry]);

  function changeRegistration() {
    if (busy || loading || !registration) return;
    const joining = registration.status === null;
    void run(async () => {
      let left: Leave | null = null;
      try {
        if (joining) await api.joinEvent(event.event_id);
        else left = await api.leaveEvent(event.event_id);
      } finally {
        // An email failure can happen after the backend changes the registration.
        try { setRegistration(await api.registration(event.event_id)); setError(''); }
        catch (error) {
          setRegistration(null); setError('Could not refresh registration. Try again before joining or leaving.');
          throw error;
        }
      }
      if (left?.promoted_member_id) {
        await onPromotion(event.event_id);
        return 'You left the event. The next waitlisted member was promoted.';
      }
      return joining ? 'Your registration status has been updated.' : 'You left the event.';
    });
  }

  return <div className="event-registration">
    {loading && <small role="status">Loading registration…</small>}
    {error && <><small className="registration-error" role="alert">{error}</small><button className="secondary" disabled={busy || loading} onClick={() => setRetry(current => current + 1)}>Retry registration</button></>}
    {registration && <>
      {registration.status === 'registered' && <span className="badge">Registered</span>}
      {registration.status === 'waitlist' && <span className="badge">Waitlisted{registration.position != null ? `, position ${registration.position}` : ', position unavailable'}</span>}
      <button className={registration.status === null ? 'primary' : 'secondary'} disabled={busy || loading}
        aria-label={`${registration.status === null ? 'Join' : 'Leave'} ${event.name}`} onClick={changeRegistration}>
        {registration.status === null ? 'Join' : 'Leave'}
      </button>
    </>}
  </div>;
}
