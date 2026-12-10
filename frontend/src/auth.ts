/** App authentication interface. Amplify is loaded only in real mode. */
import type { Session } from './types';

export const mockMode = import.meta.env.VITE_USE_MOCK_API !== 'false';
export const demoAccounts: Session[] = [
  { member_id: 'member-jordan', display_name: 'Jordan Lee', role: 'member' },
  { member_id: 'member-casey', display_name: 'Casey Morgan', role: 'member' },
  { member_id: 'officer-alex', display_name: 'Alex Rivera', role: 'officer' },
];

export interface AuthProvider {
  getSession(): Session | null;
  signIn(demoMemberId?: string): Promise<Session | null>;
  signOut(): Promise<void>;
  getAccessToken(): Promise<string>;
}

let session: Session | null = null;
let restoration: Promise<Session | null> | undefined;

export function restoreSession(): Promise<Session | null> {
  if (mockMode) return Promise.resolve(session);
  // React StrictMode may request restoration twice while the OAuth callback runs.
  return restoration ??= import('./lib/auth').then(cognito => cognito.getSession())
    .then(restored => { session = restored; return session; })
    .finally(() => { restoration = undefined; });
}

export const auth: AuthProvider = {
  getSession: () => session,
  async signIn(demoMemberId) {
    if (!mockMode) {
      await (await import('./lib/auth')).login();
      return null; // Cognito redirects back to the app, which restores the session.
    }
    const account = demoAccounts.find(item => item.member_id === demoMemberId);
    if (!account) throw new Error('Choose a demo account.');
    session = { ...account };
    return session;
  },
  async signOut() {
    if (!mockMode) await (await import('./lib/auth')).logout();
    session = null;
  },
  async getAccessToken() {
    if (mockMode) throw new Error('Demo sessions cannot call the real backend.');
    const token = await (await import('./lib/auth')).getAccessToken();
    if (!token) throw new Error('Your session has ended. Sign out and sign in again.');
    return token;
  },
};
