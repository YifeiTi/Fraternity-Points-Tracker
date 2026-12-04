/** The only authentication integration file. No real credentials in demo mode. */
import type { Session } from './types';

export const mockMode = import.meta.env.VITE_USE_MOCK_API !== 'false';
export const demoAccounts: Session[] = [
  { member_id: 'member-jordan', display_name: 'Jordan Lee', role: 'member' },
  { member_id: 'member-casey', display_name: 'Casey Morgan', role: 'member' },
  { member_id: 'officer-alex', display_name: 'Alex Rivera', role: 'officer' },
];

export interface AuthProvider {
  getSession(): Session | null;
  signIn(demoMemberId?: string): Promise<Session>;
  signOut(): Promise<void>;
  getAccessToken(): Promise<string>;
}

let session: Session | null = null;

export const auth: AuthProvider = {
  getSession: () => session,
  async signIn(demoMemberId) {
    if (!mockMode) {
      // TODO(yifei): Start Cognito sign-in and map the verified session to Session.
      throw new Error('Cognito sign-in is not connected yet. Use demo mode to preview the app.');
    }
    const account = demoAccounts.find(item => item.member_id === demoMemberId);
    if (!account) throw new Error('Choose a demo account.');
    session = { ...account };
    return session;
  },
  async signOut() { session = null; /* TODO(yifei): End Cognito session here. */ },
  async getAccessToken() {
    // TODO(yifei): Return/refresh the Cognito access token; never send a demo token.
    throw new Error('Cognito token integration is not connected yet.');
  },
};
