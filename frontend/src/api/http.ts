import type { AuthProvider } from '../auth';
import type { TrackerApi } from '../types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export function createHttpApi(baseUrl: string, auth: AuthProvider): TrackerApi {
  const segment = encodeURIComponent;
  const query = (params: object = {}) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => { if (value !== undefined) search.set(key, String(value)); });
    return search.size ? `?${search}` : '';
  };
  async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    if (!baseUrl) throw new Error('Set VITE_API_BASE_URL before using the backend.');
    const token = await auth.getAccessToken();
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(response.status, data?.error?.code ?? 'HTTP_ERROR', data?.error?.message ?? `Request failed (${response.status})`);
    return data as T;
  }
  return {
    listEvents: params => request(`/events${query(params)}`),
    getEvent: id => request(`/events/${segment(id)}`),
    createEvent: body => request('/events', 'POST', body),
    registration: id => request(`/events/${segment(id)}/registration`),
    joinEvent: id => request(`/events/${segment(id)}/join`, 'POST'),
    leaveEvent: id => request(`/events/${segment(id)}/leave`, 'POST'),
    listActiveMembers: params => request(`/members${query(params)}`),
    listAttendance: (id, params) => request(`/events/${segment(id)}/attendance${query(params)}`),
    recordAttendance: (id, memberIds) => request(`/events/${segment(id)}/attendance`, 'POST', { member_ids: memberIds }),
    points: () => request('/members/me/points'),
    history: params => request(`/members/me/history${query(params)}`),
    leaderboard: params => request(`/leaderboard${query(params)}`),
    addMember: body => request('/members', 'POST', body),
    inactivateMember: id => request(`/members/${segment(id)}/inactivate`, 'POST'),
  };
}
