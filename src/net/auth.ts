import type { Session, User } from '@supabase/supabase-js';
import { siteRedirectUrl, supabase, supabaseReady } from './supabase';

/** The email verification link is valid for 10 minutes (set in the Supabase dashboard). */
export const VERIFY_MINUTES = 10;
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

export function savePendingVerification(email: string): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ email, sentAt: Date.now() } satisfies PendingVerification));
  } catch {
    // Local storage can be blocked. The sign-up flow still works for this page load.
  }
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

function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('email not confirmed')) return 'Verify your email first. Open the link in your inbox (it expires after 10 minutes), or send a new link.';
  if (m.includes('invalid login credentials')) return 'Wrong email/username or password.';
  if (m.includes('user already registered')) return 'This email already has an account. Log in instead.';
  if (m.includes('database error saving new user')) return 'That username is already taken. Pick another username.';
  if (m.includes('over_email_send_rate_limit') || m.includes('rate limit')) return 'Too many emails for now. Wait about a minute, then try again.';
  if (m.includes('email_address_not_authorized')) return 'The built-in Supabase email service can only send test mail to team members. Add a custom SMTP provider in Supabase (see SUPABASE_SETUP.md).';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Cannot reach Supabase. Check your internet connection and the Supabase URL.';
  if (m.includes('relation') && m.includes('does not exist')) return 'The database tables are missing. Run supabase/schema.sql in the Supabase SQL Editor first.';
  return message;
}

function cleanUrl(): void {
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  } catch {
    // Ignore history restrictions.
  }
}

export class AuthManager {
  state: AuthState = {
    configured: supabaseReady,
    loading: supabaseReady,
    user: null,
    verification: loadPendingVerification(),
    redirectError: null,
  };

  private listeners = new Set<(state: AuthState) => void>();
  private started = false;

  onChange(fn: (state: AuthState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const next: AuthState = { ...this.state, verification: loadPendingVerification() };
    this.state = next;
    for (const fn of this.listeners) fn(next);
  }

  private readRedirectError(): string | null {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const code = hash.get('error_code') ?? query.get('error_code');
    const desc = hash.get('error_description') ?? query.get('error_description');
    if (!code && !desc) return null;
    const text = `${code ?? ''} ${desc ?? ''}`.toLowerCase();
    let message = 'Email verification failed. Try to log in, or sign up again to get a new link.';
    if (text.includes('otp_expired') || text.includes('expired')) {
      message = 'Your email verification link expired. Links last 10 minutes. Log in to get a new link, or sign up again.';
    } else if (text.includes('access_denied')) {
      message = 'The email verification link was cancelled or is no longer valid.';
    }
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch {
      // Ignore history restrictions.
    }
    return message;
  }

  async init(): Promise<void> {
    if (this.started) return;
    this.started = true;
    if (!supabase) {
      this.state.loading = false;
      this.emit();
      return;
    }
    const urlError = this.readRedirectError();
    if (urlError) this.state.redirectError = urlError;

    supabase.auth.onAuthStateChange((_event, session) => {
      // Do not await other Supabase calls inside the callback itself (auth lock rule).
      window.setTimeout(() => { void this.applySession(session); }, 0);
    });
    try {
      const { data } = await supabase.auth.getSession();
      await this.applySession(data.session);
      if (data.session && window.location.hash) cleanUrl();
    } catch {
      this.state.user = null;
    }
    this.state.loading = false;
    this.emit();
  }

  private async applySession(session: Session | null): Promise<void> {
    if (!supabase || !session?.user) {
      this.state.user = null;
      this.state.loading = false;
      this.emit();
      return;
    }
    const user: User = session.user;
    let username = '';
    try {
      const { data } = await supabase.from('profiles').select('username').eq('id', user.id).maybeSingle();
      if (data && typeof (data as { username?: unknown }).username === 'string') {
        username = (data as { username: string }).username;
      }
    } catch {
      // Fall back to the sign-up metadata below.
    }
    if (!username) {
      const meta = user.user_metadata as { username?: unknown } | undefined;
      username = typeof meta?.username === 'string' ? meta.username : (user.email?.split('@')[0] ?? 'Player');
    }
    this.state.user = { id: user.id, email: user.email ?? null, username };
    this.state.loading = false;
    if (this.state.verification) clearPendingVerification();
    this.state.verification = null;
    this.emit();
  }

  clearRedirectError(): void {
    this.state.redirectError = null;
    this.emit();
  }

  /** Drop the "waiting for email verification" state, for example to use another email. */
  forgetVerification(): void {
    clearPendingVerification();
    this.state.verification = null;
    this.emit();
  }

  async signUp(usernameInput: string, emailInput: string, password: string): Promise<AuthResult> {
    if (!supabase) return { ok: false, message: 'Online accounts are not set up yet. Add the Supabase URL and key to .env, then rebuild.' };
    const username = usernameInput.trim();
    const email = emailInput.trim().toLowerCase();
    if (!USERNAME_RE.test(username)) return { ok: false, message: 'Username must be 3 to 16 letters, numbers or underscores.' };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, message: 'Enter a valid email address.' };
    if (password.length < 6) return { ok: false, message: 'Password must have at least 6 characters.' };

    try {
      const { data: existing, error: checkError } = await supabase
        .from('profiles')
        .select('id')
        .eq('username_lower', username.toLowerCase())
        .limit(1);
      if (checkError) return { ok: false, message: friendlyError(checkError.message) };
      if (existing && existing.length > 0) return { ok: false, message: 'That username is already taken. Pick another one.' };
    } catch (error) {
      return { ok: false, message: friendlyError(error instanceof Error ? error.message : 'Cannot check the username.') };
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { username },
          emailRedirectTo: siteRedirectUrl(),
        },
      });
      if (error) return { ok: false, message: friendlyError(error.message) };
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return { ok: false, message: 'This email already has an account. Log in instead, or send a new verification email.' };
      }
      if (data.session) {
        await this.applySession(data.session);
        return { ok: true, message: 'Account created. You are logged in.' };
      }
      savePendingVerification(email);
      this.state.verification = { email, sentAt: Date.now() };
      this.emit();
      return {
        ok: true,
        pending: true,
        message: `We sent a verification link to ${email}. Open it within 10 minutes to finish sign-up.`,
      };
    } catch (error) {
      return { ok: false, message: friendlyError(error instanceof Error ? error.message : 'Sign-up failed.') };
    }
  }

  async signIn(identifierInput: string, password: string): Promise<AuthResult> {
    if (!supabase) return { ok: false, message: 'Online accounts are not set up yet. Add the Supabase URL and key to .env, then rebuild.' };
    const identifier = identifierInput.trim();
    if (!identifier) return { ok: false, message: 'Enter your email or username.' };
    if (!password) return { ok: false, message: 'Enter your password.' };
    let email = identifier;
    try {
      if (!identifier.includes('@')) {
        const { data, error } = await supabase.rpc('email_for_login', { p_username: identifier });
        if (error) return { ok: false, message: friendlyError(error.message) };
        if (!data || typeof data !== 'string') return { ok: false, message: 'No account uses that username.' };
        email = data;
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const message = friendlyError(error.message);
        if (error.message.toLowerCase().includes('email not confirmed')) {
          // Keep the original send time when possible, so the 10-minute countdown stays honest.
          if (!loadPendingVerification()) savePendingVerification(email);
          this.state.verification = loadPendingVerification();
          this.emit();
        }
        return { ok: false, message };
      }
      await this.applySession(data.session);
      return { ok: true, message: 'Logged in.' };
    } catch (error) {
      return { ok: false, message: friendlyError(error instanceof Error ? error.message : 'Login failed.') };
    }
  }

  async resendVerification(emailInput?: string): Promise<AuthResult> {
    if (!supabase) return { ok: false, message: 'Online accounts are not set up yet.' };
    const pending = loadPendingVerification();
    const email = (emailInput ?? pending?.email ?? '').trim().toLowerCase();
    if (!email) return { ok: false, message: 'Enter your email first.' };
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: siteRedirectUrl() },
      });
      if (error) return { ok: false, message: friendlyError(error.message) };
      savePendingVerification(email);
      this.state.verification = { email, sentAt: Date.now() };
      this.emit();
      return { ok: true, pending: true, message: `New verification link sent to ${email}. It expires in 10 minutes.` };
    } catch (error) {
      return { ok: false, message: friendlyError(error instanceof Error ? error.message : 'Could not send the email.') };
    }
  }

  async signOut(): Promise<void> {
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // The local state is cleared below even if the network call fails.
      }
    }
    this.state.user = null;
    this.emit();
  }
}
