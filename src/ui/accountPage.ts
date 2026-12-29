import type { AuthManager, AuthState, PendingVerification } from '../net/auth';
import { VERIFY_MINUTES, verificationSecondsLeft } from '../net/auth';
import { PASSWORD_MAX, PASSWORD_MIN, loginLockSeconds, passwordIssue } from '../net/security';
import { escapeHtml } from '../core/format';
import { icon } from './icons';

export interface AccountCallbacks {
  onBack(): void;
  /** The login state changed (logged in or logged out). */
  onAuthChanged(): void;
}

function formatCountdown(total: number): string {
  const s = Math.max(0, total);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Login, sign-up and the "check your email" screen. A new account cannot log in
 * until the email link is opened. The link is valid for 10 minutes.
 */
export class AccountPage {
  private page: HTMLElement | null = null;
  private mode: 'login' | 'signup';
  private busy = false;
  private message = '';
  private messageKind: 'error' | 'ok' = 'error';
  private timer = 0;
  private unsub: (() => void) | null = null;

  constructor(
    private root: HTMLElement,
    private auth: AuthManager,
    private cb: AccountCallbacks,
    initialMode: 'login' | 'signup' = 'login',
  ) {
    this.mode = initialMode;
    this.render();
    this.unsub = auth.onChange((state) => {
      if (!this.page?.isConnected) return;
      // A successful email verification arrives here as a logged-in user.
      if (state.user) {
        this.busy = false;
        this.message = '';
        this.cb.onAuthChanged();
      }
      this.render();
    });
    this.timer = window.setInterval(() => {
      if (!this.page?.isConnected) return;
      this.updateCountdown();
      this.updateLoginLock();
    }, 1000);
  }

  destroy(): void {
    this.unsub?.();
    this.unsub = null;
    window.clearInterval(this.timer);
  }

  private state(): AuthState {
    return this.auth.state;
  }

  private render(): void {
    const state = this.state();
    this.root.innerHTML = this.template(state);
    this.page = this.root.querySelector<HTMLElement>('.page-account');
    if (!this.page) return;
    this.page.addEventListener('click', this.onClick);
    const form = this.page.querySelector<HTMLFormElement>('#account-form');
    form?.addEventListener('submit', this.onSubmit);
    this.updateCountdown();
    this.updateLoginLock();
  }

  private messageHtml(): string {
    if (!this.message) return '';
    return `<p class="account-msg ${this.messageKind === 'ok' ? 'is-ok' : 'is-error'}" role="alert">${icon(this.messageKind === 'ok' ? 'check' : 'warning')}<span>${escapeHtml(this.message)}</span></p>`;
  }

  private verifyPanel(pending: PendingVerification): string {
    return `
      <div class="account-card card">
        <span class="eyebrow">EMAIL VERIFICATION</span>
        <h2>CHECK YOUR EMAIL</h2>
        <p class="account-copy">We sent a verification link to <b>${escapeHtml(pending.email)}</b>. Open the link in that email to finish creating your account. You cannot log in until the email is verified.</p>
        <div class="verify-box" id="verify-box">
          <span>LINK EXPIRES IN</span>
          <b id="verify-countdown">10:00</b>
          <small id="verify-note">The link works once, within ${VERIFY_MINUTES} minutes.</small>
        </div>
        ${this.messageHtml()}
        <div class="account-actions">
          <button class="btn btn-primary btn-block" type="button" data-action="resend" id="resend-btn">${icon('radio')}SEND A NEW LINK</button>
          <button class="btn btn-ghost btn-block" type="button" data-action="forget">USE ANOTHER EMAIL</button>
          <button class="btn btn-ghost btn-block" type="button" data-action="show-login">I ALREADY VERIFIED — LOG IN</button>
        </div>
      </div>`;
  }

  private formPanel(): string {
    const isSignup = this.mode === 'signup';
    return `
      <div class="account-card card">
        <div class="account-tabs" role="tablist" aria-label="Account">
          <button class="account-tab${!isSignup ? ' is-selected' : ''}" type="button" role="tab" aria-selected="${!isSignup}" data-action="mode-login">LOG IN</button>
          <button class="account-tab${isSignup ? ' is-selected' : ''}" type="button" role="tab" aria-selected="${isSignup}" data-action="mode-signup">CREATE ACCOUNT</button>
        </div>
        <h2>${isSignup ? 'MAKE YOUR ACCOUNT' : 'WELCOME BACK'}</h2>
        <p class="account-copy">${isSignup
          ? `Use a username, an email address and a password with at least ${PASSWORD_MIN} characters, including a letter and a number. We send a verification link to your email. Open the link to finish sign-up.`
          : 'Log in with your email address and your password.'}</p>
        <form id="account-form" class="account-form" autocomplete="on" novalidate>
          ${isSignup ? `
          <label class="field">
            <span>Username <em>· shown in races and on the leaderboard</em></span>
            <input class="field-input" id="acc-username" name="username" type="text" maxlength="16" autocomplete="username" placeholder="3–16 letters, numbers, _" required />
          </label>` : ''}
          ${isSignup ? `
          <label class="field">
            <span>Email</span>
            <input class="field-input" id="acc-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required />
          </label>` : `
          <label class="field">
            <span>Email</span>
            <input class="field-input" id="acc-identifier" name="identifier" type="email" autocomplete="username" placeholder="you@example.com" required />
          </label>`}
          <label class="field">
            <span>Password</span>
            <input class="field-input" id="acc-password" name="password" type="password" maxlength="${PASSWORD_MAX}" minlength="${isSignup ? PASSWORD_MIN : undefined}" autocomplete="${isSignup ? 'new-password' : 'current-password'}" placeholder="${isSignup ? `${PASSWORD_MIN}+ characters, letters and numbers` : 'Your password'}" required />
          </label>
          ${isSignup ? `
          <label class="field">
            <span>Repeat password</span>
            <input class="field-input" id="acc-password2" name="password2" type="password" maxlength="${PASSWORD_MAX}" autocomplete="new-password" placeholder="Type the password again" required />
          </label>` : ''}
          ${this.messageHtml()}
          <button class="btn btn-primary btn-lg btn-block" type="submit" id="account-submit"${this.busy ? ' disabled' : ''}>${icon(isSignup ? 'check' : 'play')}${this.busy ? 'PLEASE WAIT…' : isSignup ? 'CREATE ACCOUNT' : 'LOG IN'}</button>
        </form>
        <p class="account-foot">${isSignup
          ? `Already have an account? <button class="link-btn" type="button" data-action="mode-login">Log in</button>`
          : `New here? <button class="link-btn" type="button" data-action="mode-signup">Create an account</button>`}</p>
        ${isSignup ? '<p class="account-foot">By creating an account you accept the Terms of Use and Privacy Policy in the game menu under <b>Legal &amp; Privacy</b>.</p>' : ''}
      </div>`;
  }

  private template(state: AuthState): string {
    let body: string;
    if (!state.configured) {
      body = `
        <div class="account-card card">
          <span class="eyebrow">ONLINE FEATURES</span>
          <h2>NOT AVAILABLE RIGHT NOW</h2>
          <p class="account-copy">Accounts, the Track Time leaderboard and online races are not available right now. The rest of the game works normally.</p>
          <ol class="account-steps">
            <li>Follow <b>FIREBASE_SETUP.md</b> in the game folder. It shows every step in the Firebase console.</li>
            <li>Turn on Email/Password sign-in, create a Realtime Database and publish <code>firebase/database.rules.json</code>.</li>
            <li>Put the five <code>VITE_FIREBASE_*</code> values in <code>.env</code>.</li>
            <li>Build and publish the game again with <code>npm run build</code>.</li>
          </ol>
          <div class="account-actions">
            <button class="btn btn-primary btn-block" type="button" data-action="back">${icon('chevronLeft')}BACK TO MENU</button>
          </div>
        </div>`;
    } else if (state.user) {
      body = `
        <div class="account-card card">
          <span class="eyebrow">LOGGED IN</span>
          <h2>${escapeHtml(state.user.username)}</h2>
          <p class="account-copy">${escapeHtml(state.user.email ?? 'No email on this account')}</p>
          <p class="account-note">${icon('info')}<span>Your username is shown to other players in online races and on the Track Time leaderboard. Your email stays private.</span></p>
          <div class="account-actions">
            <button class="btn btn-primary btn-block" type="button" data-action="back">${icon('chevronLeft')}BACK TO MENU</button>
            <button class="btn btn-ghost btn-block btn-danger-ghost" type="button" data-action="logout">${icon('exitFullscreen')}LOG OUT</button>
          </div>
        </div>`;
    } else if (state.verification) {
      body = this.verifyPanel(state.verification);
    } else {
      body = this.formPanel();
    }
    return `
      <section class="page page-account" aria-label="Account">
        <header class="topbar">
          <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>BACK</span></button>
          <div class="topbar-title">
            <span class="eyebrow">SUPER FORMULA ONLINE</span>
            <h1>ACCOUNT</h1>
          </div>
          <div class="topbar-side"><span class="ctx-chip">${icon('lock')} EMAIL + USERNAME</span></div>
        </header>
        <div class="account-layout">
          <div class="account-side">
            <span class="eyebrow">WHY AN ACCOUNT?</span>
            <h2>RACE ONLINE.<br><span>SET A TIME.</span></h2>
            <ul class="account-perks">
              <li>${icon('grid')}<span><b>Online races.</b> Join a room with a code and race other players on the same circuit.</span></li>
              <li>${icon('trophy')}<span><b>Track Time leaderboard.</b> Post your best lap for every circuit.</span></li>
              <li>${icon('lock')}<span><b>Email check.</b> New accounts must verify their email before the first login. The link is valid for 10 minutes.</span></li>
            </ul>
          </div>
          <div class="account-main">${body}</div>
        </div>
      </section>`;
  }

  private updateCountdown(): void {
    const box = this.page?.querySelector<HTMLElement>('#verify-box');
    const countdown = this.page?.querySelector<HTMLElement>('#verify-countdown');
    const note = this.page?.querySelector<HTMLElement>('#verify-note');
    const resend = this.page?.querySelector<HTMLButtonElement>('#resend-btn');
    const pending = this.state().verification;
    if (!box || !countdown || !pending) return;
    const left = verificationSecondsLeft(pending);
    countdown.textContent = formatCountdown(left);
    box.classList.toggle('is-expired', left <= 0);
    if (note) note.textContent = left <= 0
      ? 'The 10 minutes are up. Send a new link if the old one does not work.'
      : `The link works once, within ${VERIFY_MINUTES} minutes of sending.`;
    if (resend) {
      const cooldown = Math.max(0, 60 - Math.floor((Date.now() - pending.sentAt) / 1000));
      const blocked = this.busy || cooldown > 0;
      resend.disabled = blocked;
      resend.innerHTML = blocked && cooldown > 0
        ? `${icon('radio')}NEW LINK IN ${cooldown}s`
        : `${icon('radio')}SEND A NEW LINK`;
    }
  }

  /** Show the wait time on the login button after repeated wrong passwords. */
  private updateLoginLock(): void {
    if (this.mode !== 'login' || this.busy) return;
    const submit = this.page?.querySelector<HTMLButtonElement>('#account-submit');
    const email = this.page?.querySelector<HTMLInputElement>('#acc-identifier')?.value ?? '';
    const pending = this.state().verification;
    if (!submit || pending) return;
    const wait = loginLockSeconds(email);
    submit.disabled = wait > 0;
    submit.innerHTML = wait > 0 ? `${icon('lock')}WAIT ${wait}s` : `${icon('play')}LOG IN`;
  }

  private setMessage(text: string, kind: 'error' | 'ok'): void {
    this.message = text;
    this.messageKind = kind;
  }

  private switchMode(mode: 'login' | 'signup'): void {
    this.mode = mode;
    this.message = '';
    this.busy = false;
    this.render();
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    const actionEl = target?.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'back') { this.cb.onBack(); return; }
    if (action === 'logout') {
      this.busy = true;
      void this.auth.signOut().then(() => {
        this.busy = false;
        if (this.page?.isConnected) this.render();
        this.cb.onAuthChanged();
      });
      return;
    }
    if (action === 'mode-login') { this.switchMode('login'); return; }
    if (action === 'mode-signup') { this.switchMode('signup'); return; }
    if (action === 'show-login') {
      if (this.busy) return;
      this.busy = true;
      this.setMessage('', 'ok');
      this.render();
      void this.auth.recheckVerification().then((res) => {
        this.busy = false;
        if (res.ok) return; // The auth listener shows the logged-in card.
        this.setMessage(res.message, 'error');
        if (this.page?.isConnected) this.render();
      });
      return;
    }
    if (action === 'forget') {
      this.auth.forgetVerification();
      this.message = '';
      this.switchMode('signup');
      return;
    }
    if (action === 'resend') {
      const pending = this.state().verification;
      if (!pending || this.busy) return;
      this.busy = true;
      this.setMessage('', 'ok');
      this.render();
      void this.auth.resendVerification(pending.email).then((res) => {
        this.busy = false;
        this.setMessage(res.message, res.ok ? 'ok' : 'error');
        if (this.page?.isConnected) this.render();
      });
    }
  };

  private onSubmit = (e: SubmitEvent): void => {
    e.preventDefault();
    if (this.busy) return;
    const form = e.currentTarget as HTMLFormElement;
    const val = (id: string): string => (form.querySelector<HTMLInputElement>(`#${id}`)?.value ?? '').trim();
    const password = form.querySelector<HTMLInputElement>('#acc-password')?.value ?? '';
    if (this.mode === 'signup') {
      const username = val('acc-username');
      const email = val('acc-email');
      const password2 = form.querySelector<HTMLInputElement>('#acc-password2')?.value ?? '';
      if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
        this.setMessage('Username must be 3 to 16 letters, numbers or underscores.', 'error');
        this.render();
        return;
      }
      if (!/^\S+@\S+\.\S+$/.test(email)) {
        this.setMessage('Enter a valid email address.', 'error');
        this.render();
        return;
      }
      const issue = passwordIssue(password);
      if (issue) {
        this.setMessage(issue, 'error');
        this.render();
        return;
      }
      if (password !== password2) {
        this.setMessage('The two passwords do not match.', 'error');
        this.render();
        return;
      }
      this.busy = true;
      this.setMessage('', 'ok');
      this.render();
      void this.auth.signUp(username, email, password).then((res) => {
        this.busy = false;
        this.setMessage(res.message, res.ok ? 'ok' : 'error');
        if (this.page?.isConnected) this.render();
        if (res.ok) this.cb.onAuthChanged();
      });
      return;
    }
    const identifier = val('acc-identifier');
    if (!identifier || !password) {
      this.setMessage('Enter your email address and your password.', 'error');
      this.render();
      return;
    }
    this.busy = true;
    this.setMessage('', 'ok');
    this.render();
    void this.auth.signIn(identifier, password).then((res) => {
      this.busy = false;
      this.setMessage(res.message, res.ok ? 'ok' : 'error');
      if (this.page?.isConnected) this.render();
      if (res.ok) this.cb.onAuthChanged();
    });
  };
}

