import {
  applyActionCode,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type ActionCodeSettings,
  type User,
} from 'firebase/auth';
import { get, ref, runTransaction, update } from 'firebase/database';
import { firebaseAuth, firebaseDb, firebaseReady, firebaseInitError, siteRedirectUrl } from './firebase';
import { clearLoginFailures, loginLockSeconds, passwordIssue, recordLoginFailure, resendWaitSeconds } from './security';

/**
 * The "check your email" screen shows a 10-minute countdown after the latest
 * verification email. Firebase's own email link has a fixed 1-hour lifetime and
 * no setting to shorten it, so the countdown is kept in the app and saved in the
 * database (`verifications/<uid>/sentAt`). A verified email can always log in.
 */
export const VERIFY_MINUTES = 10;
const VERIFY_WINDOW_MS = VERIFY_MINUTES * 60 * 1000;
const PENDING_KEY = 'superformula.verify.v1';
const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

export interface PendingVerification {
  email: string;
  sentAt: number;
}

export interface AuthUser {
  id: string;
  email: string | null;
  username: string;
}

export interface AuthState {
  configured: boolean;
  loading: boolean;
  user: AuthUser | null;
  verification: PendingVerification | null;
  redirectError: string | null;
}

export interface AuthResult {
  ok: boolean;
  message: string;
  pending?: boolean;
}

export function loadPendingVerification(): PendingVerification | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingVerification>;
    if (typeof parsed.email !== 'string' || typeof parsed.sentAt !== 'number') return null;
    return { email: parsed.email, sentAt: parsed.sentAt };
  } catch {
    return null;
  }
}

function storePending(pending: PendingVerification): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Local storage can be blocked. Verification still works for this page load.
  }
}

export function savePendingVerification(email: string): void {
  storePending({ email, sentAt: Date.now() });
}

export function clearPendingVerification(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // Ignore blocked storage.
  }
}

export function verificationSecondsLeft(pending: PendingVerification): number {
  return Math.max(0, VERIFY_MINUTES * 60 - Math.floor((Date.now() - pending.sentAt) / 1000));
}

/** Firebase codes that mean the email or password was wrong (not a network or setup fault). */
function isWrongCredential(error: unknown): boolean {
  const code = typeof error === 'object' && error && 'code' in error
    ? String((error as { code: unknown }).code).toLowerCase()
    : '';
  return code === 'auth/wrong-password'
    || code === 'auth/user-not-found'
    || code === 'auth/invalid-credential'
    || code === 'auth/invalid-login-credentials';
}

function friendlyError(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error
    ? String((error as { code: unknown }).code)
    : '';
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const text = `${code} ${raw}`.toLowerCase();
  if (text.includes('auth/email-already-in-use')) return 'This email already has an account. Log in instead.';
  if (text.includes('auth/invalid-email')) return 'Enter a valid email address.';
  if (text.includes('auth/weak-password')) return 'Password must have at least 6 characters.';
  if (
    text.includes('auth/wrong-password')
    || text.includes('auth/user-not-found')
    || text.includes('auth/invalid-credential')
    || text.includes('auth/invalid-login-credentials')
  ) return 'Wrong email or password.';
  if (text.includes('auth/too-many-requests')) return 'Too many emails or attempts for now. Wait a few minutes, then try again.';
  if (text.includes('auth/network-request-failed') || text.includes('auth/network-error')) {
    return 'Cannot reach Firebase. Check your internet connection.';
  }
  if (text.includes('auth/operation-not-allowed')) {
    return 'Email sign-in is not turned on in Firebase. Enable Email/Password in Authentication → Sign-in method.';
  }
  if (text.includes('auth/unauthorized-continue-uri') || text.includes('auth/unauthorized-domain')) {
    return 'This website address is not allowed in Firebase. Add it under Authentication → Settings → Authorized domains.';
  }
  if (text.includes('auth/missing-continue-uri') || text.includes('auth/invalid-continue-uri')) {
    return 'Firebase needs a valid game address. Check the Authorized domains in Firebase Authentication.';
  }
  if (text.includes('auth/expired-action-code') || text.includes('auth/invalid-action-code')) {
    return 'This verification link is no longer valid. Send a new link or log in if your email is already verified.';
  }
  if (text.includes('permission_denied') || text.includes('permission denied')) {
    return 'Firebase Database refused this action. Check that firebase/database.rules.json is published in Firebase.';
  }
  if (text.includes('auth/api-key-not-valid') || text.includes('auth/invalid-api-key')) {
    return 'The Firebase API key is not valid. Check the VITE_FIREBASE_* values in .env.';
  }
  return raw || 'Firebase request failed.';
}

function actionCodeSettings(): ActionCodeSettings {
  // The email link goes straight to the game with the action code, so the game
  // can verify the email itself and log the player in at once.
  return { url: siteRedirectUrl(), handleCodeInApp: true };
}

export class AuthManager {
  state: AuthState = {
    configured: firebaseReady,
    loading: firebaseReady,
    user: null,
    verification: null,
    redirectError: null,
  };

  private listeners = new Set<(state: AuthState) => void>();
  private started = false;
  private fbUser: User | null = null;
  private signingUp = false;
  private rechecking = false;

  onChange(fn: (state: AuthState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const next: AuthState = { ...this.state };
    this.state = next;
    for (const fn of this.listeners) fn(next);
  }

  async init(): Promise<void> {
    if (this.started) return;
    this.started = true;
    if (!firebaseAuth || !firebaseDb) {
      this.state.loading = false;
      this.emit();
      return;
    }
    const auth = firebaseAuth;
    // A verification link opens the game with mode=verifyEmail and an oobCode.
    void this.handleEmailAction();
    onAuthStateChanged(auth, (user) => {
      this.fbUser = user;
      if (this.signingUp) return;
      void this.handleFirebaseUser();
    });
    // When the player opens the email link in another tab and comes back, check again.
    const recheck = (): void => {
      if (document.hidden) return;
      if (!this.fbUser || this.state.user || this.rechecking) return;
      void this.recheckVerification(true);
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
  }

  /**
   * Apply an email verification link that lands on the game page
   * (`?mode=verifyEmail&oobCode=...`). When it works, the player is logged in
   * at once. When the link is bad, the player gets a short message.
   */
  private async handleEmailAction(): Promise<void> {
    if (!firebaseAuth || !firebaseDb) return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const code = params.get('oobCode');
    if (mode !== 'verifyEmail' || !code) return;
    for (const key of ['mode', 'oobCode', 'apiKey', 'lang', 'tenantId']) params.delete(key);
    const query = params.toString();
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
    } catch {
      // The URL stays as it is; the code is only used once below.
    }
    try {
      await applyActionCode(firebaseAuth, code);
    } catch (error) {
      this.state.redirectError = friendlyError(error);
      this.emit();
      return;
    }
    const user = firebaseAuth.currentUser ?? this.fbUser;
    if (!user) {
      this.state.redirectError = 'Your email is verified. Log in now.';
      this.emit();
      return;
    }
    try {
      await reload(user);
      await user.getIdToken(true);
    } catch {
      // The state check below reads the current user again.
    }
    // A fresh verification starts a new 10-minute countdown for the login screen.
    try {
      await this.writeVerification(user.uid, user.email ?? '', Date.now());
    } catch {
      // Only a helper for the countdown; login does not depend on it.
    }
    await this.evaluateVerification(user);
  }

  private async readVerification(uid: string): Promise<PendingVerification | null> {
    if (!firebaseDb) return null;
    try {
      const snap = await get(ref(firebaseDb, `verifications/${uid}`));
      const val = snap.val() as { email?: unknown; sentAt?: unknown } | null;
      if (!val || typeof val.sentAt !== 'number') return null;
      return { email: typeof val.email === 'string' ? val.email : '', sentAt: val.sentAt };
    } catch {
      return null;
    }
  }

  private async writeVerification(uid: string, email: string, sentAt: number): Promise<void> {
    if (!firebaseDb) return;
    await update(ref(firebaseDb, `verifications/${uid}`), { email, sentAt });
  }

  private async handleFirebaseUser(): Promise<void> {
    const user = this.fbUser;
    if (!user) {
      this.state.user = null;
      this.state.verification = null;
      this.state.loading = false;
      clearPendingVerification();
      this.emit();
      return;
    }
    await this.evaluateVerification(user);
  }

  /**
   * Check a Firebase user against email verification.
   * A verified email logs in (and loads the profile). Anything else stays on the
   * "check your email" screen, and the game login is never set.
   */
  private async evaluateVerification(user: User): Promise<'verified' | 'pending'> {
    if (!firebaseAuth || !firebaseDb) return 'pending';
    try {
      await reload(user);
    } catch {
      // Offline: use the cached user state below.
    }
    const fresh = firebaseAuth.currentUser;
    if (!fresh || fresh.uid !== user.uid) return 'pending';
    this.fbUser = fresh;
    const email = fresh.email ?? '';
    const record = await this.readVerification(fresh.uid);

    if (fresh.emailVerified) {
      // Refresh the login token so the database rules see email_verified = true.
      // Without this, the old token (sent at sign-up) can say false for an hour.
      try {
        await fresh.getIdToken(true);
      } catch {
        // Offline: the online screens show a connection error.
      }
      // Keep the countdown record current; a verified email is never blocked.
      if (!record || Date.now() - record.sentAt > VERIFY_WINDOW_MS) {
        try {
          await this.writeVerification(fresh.uid, email, Date.now());
        } catch {
          // Not needed for login.
        }
      }
      await this.applyLoggedIn(fresh);
      return 'verified';
    }

    let sentAt = record?.sentAt;
    if (sentAt == null) {
      // Browser session from before the record existed: start a fresh window.
      sentAt = Date.now();
      try {
        await this.writeVerification(fresh.uid, email, sentAt);
      } catch {
        // The screen still shows the countdown; writes are blocked until verified.
      }
    }
    const pending: PendingVerification = { email, sentAt };
    this.state.user = null;
    this.state.verification = pending;
    this.state.loading = false;
    storePending(pending);
    this.emit();
    return 'pending';
  }

  private async applyLoggedIn(user: User): Promise<void> {
    let username = '';
    if (firebaseDb) {
      try {
        const snap = await get(ref(firebaseDb, `profiles/${user.uid}/username`));
        if (typeof snap.val() === 'string') username = snap.val() as string;
      } catch {
        // Fall back to the display name or email below.
      }
    }
    if (!username) username = user.displayName || (user.email?.split('@')[0] || 'Player');
    this.state.user = { id: user.uid, email: user.email ?? null, username };
    this.state.verification = null;
    this.state.loading = false;
    clearPendingVerification();
    this.emit();
  }

  clearRedirectError(): void {
    this.state.redirectError = null;
  }

  /** Drop the "waiting for email verification" state, for example to use another email. */
  forgetVerification(): void {
    clearPendingVerification();
    this.state.verification = null;
    this.state.user = null;
    this.fbUser = null;
    if (firebaseAuth?.currentUser) {
      void signOut(firebaseAuth).catch(() => { /* local state is already cleared */ });
    }
    this.emit();
  }

  private async releaseUsername(uid: string, lower: string): Promise<void> {
    if (!firebaseDb) return;
    try {
      await runTransaction(ref(firebaseDb, `usernames/${lower}`), (current) => (current === uid ? null : undefined));
    } catch {
      // The claim will be released when the account is deleted below.
    }
  }

  async signUp(usernameInput: string, emailInput: string, password: string): Promise<AuthResult> {
    if (!firebaseAuth || !firebaseDb) {
      const extra = firebaseInitError ? ` (${firebaseInitError})` : '';
      return { ok: false, message: `Online accounts are not set up yet. Add the Firebase values to .env, then rebuild.${extra}` };
    }
    const username = usernameInput.trim();
    const email = emailInput.trim().toLowerCase();
    if (!USERNAME_RE.test(username)) return { ok: false, message: 'Username must be 3 to 16 letters, numbers or underscores.' };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, message: 'Enter a valid email address.' };
    const issue = passwordIssue(password);
    if (issue) return { ok: false, message: issue };
    const lower = username.toLowerCase();
    const db = firebaseDb;
    const auth = firebaseAuth;

    try {
      const taken = await get(ref(db, `usernames/${lower}`));
      if (taken.exists()) return { ok: false, message: 'That username is already taken. Pick another one.' };
    } catch (error) {
      return { ok: false, message: friendlyError(error) };
    }

    this.signingUp = true;
    let user: User;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      user = cred.user;
    } catch (error) {
      this.signingUp = false;
      return { ok: false, message: friendlyError(error) };
    }
    const uid = user.uid;
    let claimed = false;
    try {
      const claim = await runTransaction(ref(db, `usernames/${lower}`), (current) => (current === null ? uid : undefined));
      if (!claim.committed) {
        await deleteUser(user).catch(() => signOut(auth).catch(() => {}));
        this.signingUp = false;
        this.fbUser = null;
        return { ok: false, message: 'That username is already taken. Pick another one.' };
      }
      claimed = true;
      const now = Date.now();
      await update(ref(db), {
        [`profiles/${uid}`]: { username, usernameLower: lower, createdAt: now },
        [`verifications/${uid}`]: { email, sentAt: now },
      });
      try {
        await updateProfile(user, { displayName: username });
      } catch {
        // The username is stored in the profile too.
      }
      let sendFailure: unknown = null;
      try {
        await sendEmailVerification(user, actionCodeSettings());
      } catch (error) {
        sendFailure = error;
      }
      this.signingUp = false;
      this.fbUser = user;
      const pending: PendingVerification = { email, sentAt: now };
      storePending(pending);
      this.state.user = null;
      this.state.verification = pending;
      this.state.loading = false;
      this.emit();
      if (sendFailure) {
        return { ok: false, pending: true, message: `${friendlyError(sendFailure)} Press SEND A NEW LINK to try again.` };
      }
      return {
        ok: true,
        pending: true,
        message: `We sent a verification link to ${email}. Open it within 10 minutes to finish sign-up.`,
      };
    } catch (error) {
      if (claimed) await this.releaseUsername(uid, lower);
      try {
        await deleteUser(user);
      } catch {
        try { await signOut(auth); } catch { /* ignore */ }
      }
      this.signingUp = false;
      this.fbUser = null;
      this.state.user = null;
      this.state.verification = null;
      this.emit();
      return { ok: false, message: friendlyError(error) };
    }
  }

  async signIn(emailInput: string, password: string): Promise<AuthResult> {
    if (!firebaseAuth || !firebaseDb) {
      const extra = firebaseInitError ? ` (${firebaseInitError})` : '';
      return { ok: false, message: `Online accounts are not set up yet. Add the Firebase values to .env, then rebuild.${extra}` };
    }
    const email = emailInput.trim().toLowerCase();
    if (!email) return { ok: false, message: 'Enter your email address.' };
    if (!email.includes('@')) return { ok: false, message: 'Log in with your email address. Your username is shown to other players.' };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, message: 'Enter a valid email address.' };
    // Limit password guessing: after several wrong passwords, wait before trying again.
    const wait = loginLockSeconds(email);
    if (wait > 0) return { ok: false, message: `Too many wrong passwords. Wait ${wait} seconds before you try again.` };
    if (!password) return { ok: false, message: 'Enter your password.' };
    try {
      const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
      clearLoginFailures(email);
      this.fbUser = cred.user;
      const result = await this.evaluateVerification(cred.user);
      if (result === 'verified') return { ok: true, message: 'Logged in.' };
      return { ok: false, pending: true, message: 'Verify your email first. Open the link in your inbox, or press SEND A NEW LINK.' };
    } catch (error) {
      if (isWrongCredential(error)) {
        const lock = recordLoginFailure(email);
        if (lock > 0) return { ok: false, message: `Too many wrong passwords. Wait ${lock} seconds before you try again.` };
      }
      return { ok: false, message: friendlyError(error) };
    }
  }

  async resendVerification(_emailInput?: string): Promise<AuthResult> {
    if (!firebaseAuth || !firebaseDb) return { ok: false, message: 'Online accounts are not set up yet.' };
    const user = firebaseAuth.currentUser ?? this.fbUser;
    if (!user) return { ok: false, message: 'Log in or sign up again to get a new verification link.' };
    // One email per minute, also when the button is pressed through another path.
    const pending = this.state.verification ?? loadPendingVerification();
    const resendWait = resendWaitSeconds(pending?.sentAt);
    if (resendWait > 0) return { ok: false, message: `Wait ${resendWait} seconds before you send another link.` };
    this.fbUser = user;
    try {
      await reload(user);
    } catch {
      // Use the cached user below.
    }
    const email = user.email ?? '';
    const now = Date.now();
    if (user.emailVerified) {
      // Recovery when the link is already verified but the login screen stayed
      // open: no new email is needed, start a fresh 10-minute countdown.
      try {
        await user.getIdToken(true);
      } catch {
        // The next login still refreshes the token.
      }
      try {
        await this.writeVerification(user.uid, email, now);
      } catch {
        // The state below still lets the player retry.
      }
      const pending: PendingVerification = { email, sentAt: now };
      storePending(pending);
      this.state.user = null;
      this.state.verification = pending;
      this.emit();
      return { ok: true, pending: true, message: 'Your email is already verified. Press I ALREADY VERIFIED — LOG IN.' };
    }
    try {
      await sendEmailVerification(user, actionCodeSettings());
      await this.writeVerification(user.uid, email, now);
      const pending: PendingVerification = { email, sentAt: now };
      storePending(pending);
      this.state.user = null;
      this.state.verification = pending;
      this.emit();
      return { ok: true, pending: true, message: `New verification link sent to ${email}. It expires in 10 minutes.` };
    } catch (error) {
      return { ok: false, message: friendlyError(error) };
    }
  }

  /** Check again if the email link was clicked. Called by the "I already verified" button. */
  async recheckVerification(silent = false): Promise<AuthResult> {
    if (!firebaseAuth) return { ok: false, message: 'Online accounts are not set up yet.' };
    const user = firebaseAuth.currentUser ?? this.fbUser;
    if (!user) return { ok: false, message: 'Log in or sign up again first.' };
    if (this.rechecking && silent) return { ok: false, message: '' };
    this.rechecking = true;
    try {
      this.fbUser = user;
      const result = await this.evaluateVerification(user);
      if (result === 'verified') return { ok: true, message: 'Email verified.' };
      if (silent) return { ok: false, message: '' };
      return { ok: false, message: 'Email is not verified yet. Open the link in your inbox first.' };
    } finally {
      this.rechecking = false;
    }
  }

  async signOut(): Promise<void> {
    if (firebaseAuth) {
      try {
        await signOut(firebaseAuth);
      } catch {
        // The local state is cleared below even if the network call fails.
      }
    }
    this.fbUser = null;
    this.state.user = null;
    this.state.verification = null;
    this.state.loading = false;
    clearPendingVerification();
    this.emit();
  }
}
