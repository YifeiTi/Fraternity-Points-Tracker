// Amplify exchanges Cognito's authorization code using PKCE and manages token refresh.
// API Gateway and the backend verify access tokens and enforce chapter membership.
import { Amplify } from "aws-amplify";
import { fetchAuthSession, signInWithRedirect, signOut } from "aws-amplify/auth";
import { Hub } from "aws-amplify/utils";
import "aws-amplify/auth/enable-oauth-listener";
import type { Session } from "../types";

function required(name: string, configured: string | undefined): string {
  const value = configured?.trim();
  if (!value) throw new Error(`Set ${name} in frontend/.env.local, then restart Vite or rebuild the frontend.`);
  return value;
}

const siteUrl = new URL(required("VITE_SITE_URL", import.meta.env.VITE_SITE_URL));
if (siteUrl.pathname !== "/" || siteUrl.search || siteUrl.hash || siteUrl.username || siteUrl.password
  || (siteUrl.protocol !== "https:" && !(siteUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(siteUrl.hostname)))) {
  throw new Error("VITE_SITE_URL must be an HTTPS origin, or an HTTP localhost/127.0.0.1 origin for development.");
}
if (typeof window !== "undefined" && window.location.origin !== siteUrl.origin) {
  throw new Error(`Open the frontend at ${siteUrl.origin} so Cognito can restore the login in the same browser origin.`);
}
const domain = required("VITE_COGNITO_DOMAIN", import.meta.env.VITE_COGNITO_DOMAIN);
if (!/^[a-z0-9.-]+$/i.test(domain)) {
  throw new Error("VITE_COGNITO_DOMAIN must be the Cognito hostname without https:// or a path.");
}
let redirectError: Error | undefined;
Hub.listen("auth", ({ payload }) => {
  if (payload.event === "signInWithRedirect_failure") {
    redirectError = new Error("Cognito could not finish sign-in. Check the client settings and callback URL, then try again.");
  }
});

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: required("VITE_COGNITO_USER_POOL_ID", import.meta.env.VITE_COGNITO_USER_POOL_ID),
      userPoolClientId: required("VITE_COGNITO_APP_CLIENT_ID", import.meta.env.VITE_COGNITO_APP_CLIENT_ID),
      loginWith: {
        oauth: {
          domain,
          scopes: ["openid", "email"],
          //has to match the callback/logout urls on the cognito app client exactly
          redirectSignIn: [`${siteUrl.origin}/`],
          redirectSignOut: [`${siteUrl.origin}/`],
          responseType: "code", //auth code flow, amplify does the pkce part for us
        },
      },
    },
  },
});

//sends them to the cognito login page
export async function login(): Promise<void> {
  redirectError = undefined;
  await signInWithRedirect();
}

//clears the tokens and logs out of cognito too
export async function logout(): Promise<void> {
  await signOut();
}

//just checks if anyone is logged in on this browser
export async function isSignedIn(): Promise<boolean> {
  return (await getSession()) !== null;
}

// These claims only populate the UI; the backend authorizes every API request.
export async function getSession(): Promise<Session | null> {
  const session = await fetchAuthSession();
  if (redirectError) throw redirectError;
  const access = session.tokens?.accessToken;
  if (!access) return null;
  const memberId = access.payload.sub;
  if (typeof memberId !== "string" || !memberId) throw new Error("Cognito returned a session without a member identity.");
  const email = session.tokens?.idToken?.payload.email;
  const groups = access.payload["cognito:groups"];
  return {
    member_id: memberId,
    display_name: typeof email === "string" && email ? email : memberId,
    role: Array.isArray(groups) && groups.includes("Officer") ? "officer" : "member",
  };
}

//token we send to the api, amplify refreshes it on its own when it expires
export async function getAccessToken(): Promise<string | null> {
  const session = await fetchAuthSession();
  return session.tokens?.accessToken?.toString() ?? null;
}

//only for showing/hiding officer buttons, the backend still checks roles anyway
export async function isOfficer(): Promise<boolean> {
  const session = await fetchAuthSession();
  const groups = session.tokens?.accessToken?.payload["cognito:groups"];
  return Array.isArray(groups) && groups.includes("Officer");
}
