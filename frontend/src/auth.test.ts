import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  configure: vi.fn(), fetchAuthSession: vi.fn(), signInWithRedirect: vi.fn(),
  signOut: vi.fn(), listen: vi.fn(),
}));
vi.mock('aws-amplify', () => ({ Amplify: { configure: sdk.configure } }));
vi.mock('aws-amplify/auth', () => sdk);
vi.mock('aws-amplify/auth/enable-oauth-listener', () => ({}));
vi.mock('aws-amplify/utils', () => ({ Hub: { listen: sdk.listen } }));

const signedIn = (groups = ['Officer']) => ({ tokens: {
  accessToken: { payload: { sub: 'test-cognito-sub', 'cognito:groups': groups }, toString: () => 'access-token' },
  idToken: { payload: { email: 'officer@example.invalid' }, toString: () => 'id-token' },
} });

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv('VITE_USE_MOCK_API', 'false');
  vi.stubEnv('VITE_SITE_URL', 'http://127.0.0.1:5173/');
  vi.stubEnv('VITE_COGNITO_USER_POOL_ID', 'us-east-1_test');
  vi.stubEnv('VITE_COGNITO_APP_CLIENT_ID', 'test-client');
  vi.stubEnv('VITE_COGNITO_DOMAIN', 'example.auth.us-east-1.amazoncognito.com');
  sdk.fetchAuthSession.mockResolvedValue({});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('keeps demo login independent of Cognito configuration and never supplies a real API token', async () => {
  vi.stubEnv('VITE_USE_MOCK_API', 'true');
  vi.stubEnv('VITE_COGNITO_USER_POOL_ID', '');
  const { auth, restoreSession, demoAccounts } = await import('./auth');
  expect(await auth.signIn(demoAccounts[0].member_id)).toEqual(demoAccounts[0]);
  expect(await restoreSession()).toEqual(demoAccounts[0]);
  await expect(auth.getAccessToken()).rejects.toThrow('Demo sessions');
  await auth.signOut();
  expect(auth.getSession()).toBeNull();
  expect(sdk.configure).not.toHaveBeenCalled();
});

it('configures authorization-code login with the allowed scopes and exact root callback', async () => {
  const { auth } = await import('./auth');
  expect(await auth.signIn()).toBeNull();
  expect(sdk.signInWithRedirect).toHaveBeenCalledOnce();
  expect(sdk.configure).toHaveBeenCalledWith({ Auth: { Cognito: {
    userPoolId: 'us-east-1_test', userPoolClientId: 'test-client',
    loginWith: { oauth: {
      domain: 'example.auth.us-east-1.amazoncognito.com', scopes: ['openid', 'email'],
      responseType: 'code', redirectSignIn: ['http://127.0.0.1:5173/'], redirectSignOut: ['http://127.0.0.1:5173/'],
    } },
  } } });
});

it('coalesces callback restoration and maps identity and officer UI from the access token', async () => {
  sdk.fetchAuthSession.mockResolvedValue(signedIn());
  const { auth, restoreSession } = await import('./auth');
  const first = restoreSession(), second = restoreSession();
  expect(first).toBe(second);
  expect(await first).toEqual({ member_id: 'test-cognito-sub', display_name: 'officer@example.invalid', role: 'officer' });
  expect(auth.getSession()).toEqual(await second);
  expect(sdk.fetchAuthSession).toHaveBeenCalledOnce();
});

it('treats no tokens as signed out and respects Officer group capitalization', async () => {
  const { getSession } = await import('./lib/auth');
  expect(await getSession()).toBeNull();
  sdk.fetchAuthSession.mockResolvedValue(signedIn(['officer']));
  expect(await getSession()).toMatchObject({ role: 'member' });
});

it('asks Amplify for a current access token for each request, never an ID token', async () => {
  sdk.fetchAuthSession.mockResolvedValue(signedIn());
  const { auth } = await import('./auth');
  expect(await auth.getAccessToken()).toBe('access-token');
  sdk.fetchAuthSession.mockResolvedValue({ tokens: { accessToken: { toString: () => 'refreshed-access-token' } } });
  expect(await auth.getAccessToken()).toBe('refreshed-access-token');
  sdk.fetchAuthSession.mockResolvedValue({});
  await expect(auth.getAccessToken()).rejects.toThrow('session has ended');
});

it('signs out through Amplify and clears the app session', async () => {
  sdk.fetchAuthSession.mockResolvedValue(signedIn());
  const { auth, restoreSession } = await import('./auth');
  await restoreSession();
  await auth.signOut();
  expect(sdk.signOut).toHaveBeenCalledOnce();
  expect(auth.getSession()).toBeNull();
});

it('reports missing configuration before starting a redirect', async () => {
  vi.stubEnv('VITE_COGNITO_USER_POOL_ID', '');
  const { auth } = await import('./auth');
  await expect(auth.signIn()).rejects.toThrow('VITE_COGNITO_USER_POOL_ID');
  expect(sdk.signInWithRedirect).not.toHaveBeenCalled();
});

it('rejects a browser origin that would lose OAuth state on redirect', async () => {
  vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
  const { restoreSession } = await import('./auth');
  await expect(restoreSession()).rejects.toThrow('same browser origin');
});

it('reports OAuth callback failures instead of silently showing an unsigned-in session', async () => {
  const { getSession } = await import('./lib/auth');
  sdk.listen.mock.calls[0][1]({ payload: { event: 'signInWithRedirect_failure' } });
  await expect(getSession()).rejects.toThrow('could not finish sign-in');
});
