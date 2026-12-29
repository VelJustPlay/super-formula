import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

/**
 * Firebase is optional. When the VITE_FIREBASE_* values are missing, the game
 * stays fully playable offline and the online screens show setup help.
 */
const env = import.meta.env as unknown as {
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_DATABASE_URL?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
};

/**
 * Values are sometimes copied straight from the Firebase config box, for example
 * `apiKey: "AIza...",`. Keep only the real value so pasting a full line still works.
 */
function cleanValue(value: string | undefined, label: string): string {
  let v = (value ?? '').trim();
  const match = v.match(new RegExp(`(?:^|[\\s,{])(?:${label})\\s*:\\s*["']([^"']+)["']`));
  if (match) v = match[1].trim();
  else v = v.replace(/^["']+/, '').replace(/["',;}\s]+$/, '').trim();
  return v;
}

const config = {
  apiKey: cleanValue(env.VITE_FIREBASE_API_KEY, 'apiKey'),
  authDomain: cleanValue(env.VITE_FIREBASE_AUTH_DOMAIN, 'authDomain'),
  databaseURL: cleanValue(env.VITE_FIREBASE_DATABASE_URL, 'databaseURL'),
  projectId: cleanValue(env.VITE_FIREBASE_PROJECT_ID, 'projectId'),
  appId: cleanValue(env.VITE_FIREBASE_APP_ID, 'appId'),
};

const valuesPresent = Object.values(config).every((v) => v.length > 0 && !v.includes('YOUR_'));
export const firebaseConfigured = valuesPresent;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let database: Database | null = null;
export let firebaseInitError = '';

if (valuesPresent) {
  try {
    app = initializeApp(config);
    auth = getAuth(app);
    database = getDatabase(app);
  } catch (error) {
    firebaseInitError = error instanceof Error ? error.message : 'Firebase could not start.';
    app = null;
    auth = null;
    database = null;
  }
}

/** True only when Firebase is set up and its services started. */
export const firebaseReady = Boolean(auth && database);

export const firebaseAuth = auth;
export const firebaseDb = database;

/** Where Firebase sends the player after the email verification link is clicked. */
export function siteRedirectUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

/** Turn a Firebase error into a short message for players. */
export function dbError(error: unknown, fallback = 'Firebase request failed.'): string {
  const code = typeof error === 'object' && error && 'code' in error
    ? String((error as { code: unknown }).code)
    : '';
  const message = error instanceof Error ? error.message : '';
  const text = `${code} ${message}`.toLowerCase();
  if (text.includes('permission_denied') || text.includes('permission denied')) {
    return 'Firebase Database refused this action. Publish firebase/database.rules.json in the Realtime Database Rules tab, and check that your email is verified.';
  }
  if (text.includes('network') || text.includes('offline')) {
    return 'Cannot reach Firebase. Check your internet connection.';
  }
  if (text.includes('database') && (text.includes('not found') || text.includes('invalid'))) {
    return 'Firebase Realtime Database was not found. Check VITE_FIREBASE_DATABASE_URL in .env and that you created the database.';
  }
  return message || fallback;
}
