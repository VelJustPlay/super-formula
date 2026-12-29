import { beforeEach, describe, expect, it } from 'vitest';
import {
  LOGIN_FREE_ATTEMPTS,
  PASSWORD_MAX,
  PASSWORD_MIN,
  clearLoginFailures,
  lockSecondsForFailures,
  loginLockSeconds,
  passwordIssue,
  recordLoginFailure,
  resendWaitSeconds,
} from '../src/net/security';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear() { data.clear(); },
    getItem(key: string) { return data.has(key) ? data.get(key)! : null; },
    key(index: number) { return Array.from(data.keys())[index] ?? null; },
    removeItem(key: string) { data.delete(key); },
    setItem(key: string, value: string) { data.set(key, String(value)); },
  };
}

describe('account security', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true });
  });

  it('requires strong passwords for new accounts', () => {
    expect(passwordIssue('short1a')).toContain(String(PASSWORD_MIN));
    expect(passwordIssue('alllettersonly')).toContain('letter and one number');
    expect(passwordIssue('12345678')).toContain('letter and one number');
    expect(passwordIssue('a1'.repeat(PASSWORD_MAX))).toContain(String(PASSWORD_MAX));
    expect(passwordIssue('f1racing26')).toBeNull();
  });

  it('locks after repeated wrong passwords and grows the wait', () => {
    expect(lockSecondsForFailures(LOGIN_FREE_ATTEMPTS - 1)).toBe(0);
    expect(lockSecondsForFailures(LOGIN_FREE_ATTEMPTS)).toBe(15);
    expect(lockSecondsForFailures(LOGIN_FREE_ATTEMPTS + 1)).toBe(30);
    expect(lockSecondsForFailures(LOGIN_FREE_ATTEMPTS + 4)).toBe(300);
  });

  it('records failures per email and clears them after a good login', () => {
    const now = 1_000_000;
    expect(recordLoginFailure('a@example.com', now)).toBe(0);
    expect(recordLoginFailure('a@example.com', now + 1000)).toBe(0);
    expect(loginLockSeconds('a@example.com', now + 2000)).toBe(0);
    const lock = recordLoginFailure('a@example.com', now + 3000);
    expect(lock).toBeGreaterThan(0);
    expect(loginLockSeconds('a@example.com', now + 4000)).toBeGreaterThan(0);
    expect(loginLockSeconds('b@example.com', now + 4000)).toBe(0);
    clearLoginFailures('a@example.com');
    expect(loginLockSeconds('a@example.com', now + 4000)).toBe(0);
  });

  it('limits verification email resends to one per minute', () => {
    const sentAt = 2_000_000;
    expect(resendWaitSeconds(sentAt, sentAt + 5000)).toBe(55);
    expect(resendWaitSeconds(sentAt, sentAt + 61000)).toBe(0);
    expect(resendWaitSeconds(undefined, sentAt)).toBe(0);
  });
});
