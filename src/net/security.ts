/**
 * Security helpers for accounts. These run in the browser and slow down
 * password guessing. Firebase Authentication also has its own server-side
 * limits for sign-in, sign-up and email sending. The database rules enforce
 * who may read and write data.
 */

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
/** After this many wrong passwords in a row, the player must wait. */
export const LOGIN_FREE_ATTEMPTS = 3;
export const LOGIN_GLOBAL_FREE_ATTEMPTS = 10;
export const RESEND_COOLDOWN_MS = 60 * 1000;
const GUARD_KEY = 'superformula.loginguard.v1';
/** A quiet period after the last failure clears the count. */
const RESET_AFTER_MS = 30 * 60 * 1000;

export interface GuardEntry {
  count: number;
  last: number;
}

interface GuardState {
  accounts: Record<string, GuardEntry>;
  global: GuardEntry;
}

function emptyState(): GuardState {
  return { accounts: {}, global: { count: 0, last: 0 } };
}

function readState(): GuardState {
  try {
    const raw = localStorage.getItem(GUARD_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<GuardState>;
    const state = emptyState();
    if (parsed && typeof parsed === 'object') {
      if (parsed.global && typeof parsed.global.count === 'number' && typeof parsed.global.last === 'number') {
        state.global = { count: Math.max(0, Math.floor(parsed.global.count)), last: parsed.global.last };
      }
      if (parsed.accounts && typeof parsed.accounts === 'object') {
        for (const [key, value] of Object.entries(parsed.accounts)) {
          if (value && typeof value.count === 'number' && typeof value.last === 'number') {
            state.accounts[key] = { count: Math.max(0, Math.floor(value.count)), last: value.last };
          }
        }
      }
    }
    return state;
  } catch {
    return emptyState();
  }
}

function writeState(state: GuardState): void {
  try {
    localStorage.setItem(GUARD_KEY, JSON.stringify(state));
  } catch {
    // Storage can be blocked. The in-page state below still applies.
  }
}

/** In-memory copy so the limit also works when local storage is blocked. */
let memory: GuardState = emptyState();

function state(): GuardState {
  const stored = readState();
  // Keep the larger count if storage write failed earlier in this page load.
  const accounts: Record<string, GuardEntry> = { ...stored.accounts };
  for (const [key, entry] of Object.entries(memory.accounts)) {
    const other = accounts[key];
    if (!other || entry.count > other.count || entry.last > other.last) accounts[key] = entry;
  }
  const global = memory.global.count > stored.global.count || memory.global.last > stored.global.last
    ? memory.global
    : stored.global;
  memory = { accounts, global };
  return memory;
}

function save(next: GuardState): void {
  memory = next;
  writeState(next);
}

function accountKey(email: string): string {
  return email.trim().toLowerCase().slice(0, 200) || 'unknown';
}

/** Seconds to wait for this failure count. 3 failures = 15 s, then longer, up to 5 min. */
export function lockSecondsForFailures(failures: number): number {
  if (failures < LOGIN_FREE_ATTEMPTS) return 0;
  const steps = [15, 30, 60, 120, 300];
  return steps[Math.min(steps.length - 1, failures - LOGIN_FREE_ATTEMPTS)];
}


/** Seconds left before this email may try a password again. 0 means allowed now. */
export function loginLockSeconds(email: string, now = Date.now()): number {
  const s = state();
  const key = accountKey(email);
  const accountWait = lockSecondsForFailures(s.accounts[key]?.count ?? 0);
  let wait = 0;
  const entry = s.accounts[key];
  if (entry && accountWait > 0 && now - entry.last <= RESET_AFTER_MS) {
    wait = Math.max(wait, accountWait - Math.floor((now - entry.last) / 1000));
  }
  // Too many wrong passwords across different emails in this browser: short shared pause.
  let globalWait = 0;
  if (s.global.count >= LOGIN_GLOBAL_FREE_ATTEMPTS && now - s.global.last <= RESET_AFTER_MS) {
    globalWait = Math.max(0, 120 - Math.floor((now - s.global.last) / 1000));
  }
  return Math.max(0, wait, globalWait);
}

/** Record one wrong password. Returns the seconds to wait before the next try (0 = may try now). */
export function recordLoginFailure(email: string, now = Date.now()): number {
  const s = state();
  const key = accountKey(email);
  for (const [k, entry] of Object.entries(s.accounts)) {
    if (now - entry.last > RESET_AFTER_MS) delete s.accounts[k];
  }
  const prev = now - s.accounts[key]?.last <= RESET_AFTER_MS ? s.accounts[key] : undefined;
  s.accounts[key] = { count: (prev?.count ?? 0) + 1, last: now };
  const prevGlobal = now - s.global.last <= RESET_AFTER_MS ? s.global : undefined;
  s.global = { count: (prevGlobal?.count ?? 0) + 1, last: now };
  save(s);
  return loginLockSeconds(email, now);
}

/** A correct login clears the wait for this email and lowers the shared counter. */
export function clearLoginFailures(email: string): void {
  const s = state();
  delete s.accounts[accountKey(email)];
  s.global = { count: 0, last: 0 };
  save(s);
}

/** Why a password is not allowed for a new account. null means it is allowed. */
export function passwordIssue(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Password must have at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Password must have at most ${PASSWORD_MAX} characters.`;
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

/** Seconds left before another verification email may be sent (at most 60). */
export function resendWaitSeconds(sentAt: number | undefined, now = Date.now()): number {
  if (!sentAt) return 0;
  return Math.max(0, Math.ceil((sentAt + RESEND_COOLDOWN_MS - now) / 1000));
}
