import { icon } from './icons';

export const LEGAL_UPDATED = '29 December 2026';
export const LEGAL_VERSION = '1.4';

const REPO = 'https://github.com/VelJustPlay/super-formula';
const ISSUES = `${REPO}/issues`;

/**
 * All legal text lives here. It is shown in the in-game Legal overlay and is
 * mirrored in LEGAL.md. Update both files when features or data use change.
 */
export function legalMarkup(): string {
  return `
    <div class="overlay-card legal-overlay" role="dialog" aria-modal="true" aria-label="Legal and privacy">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">LEGAL · PRIVACY · DATA · CREDITS · VERSION ${LEGAL_VERSION} · UPDATED ${LEGAL_UPDATED}</span>
          <h2>${icon('info')} LEGAL &amp; PRIVACY</h2>
          <p>The rules of the game, how your data is handled, and how accounts, the Track Time leaderboard and online races use Firebase.</p>
        </div>
        <button class="overlay-close icon-btn" type="button" data-action="close-legal" aria-label="Close legal">${icon('close')}</button>
      </header>

      <div class="legal-body">
        <section class="legal-summary">
          <b>The short version</b>
          <ul>
            <li>Super Formula is a free <b>fan-made game</b>. It is not connected to Formula 1, the FIA, or any team.</li>
            <li>It has <b>no ads and no tracking</b>. Solo play sends nothing to us.</li>
            <li>You can play <b>without an account</b>. If you create one, you give a <b>username, email and password</b>. You must verify your email before your first login. The game shows a <b>10-minute</b> countdown after it sends the link. Login uses your email address and password; your username is shown in the game.</li>
            <li>Accounts, the Track Time leaderboard and online races use <b>Google Firebase</b> (Google LLC) as the data processor. Email addresses are not shown to other players.</li>
            <li>Your settings and progress stay <b>on your device</b> in your browser's local storage.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-fan">
          <h3>1. Fan-made notice and trademarks</h3>
          <p>Super Formula is an unofficial, fan-made game. It is not affiliated with, sponsored by, or endorsed by Formula 1, Formula One Management, the FIA, or any racing team, driver, sponsor, or circuit operator.</p>
          <p>“Formula 1”, “F1”, “FIA”, team names, driver names, circuit names, logos and other marks belong to their owners. The game uses names and facts (such as circuit length and lap records) only to describe and identify real places and the 2026 season. It does not use official logos, photographs, television footage, radio audio, or music. All code, drawings, car designs, sound and text in the game are original work made for this fan project. No endorsement is claimed or implied.</p>
        </section>

        <section class="legal-section" id="legal-terms">
          <h3>2. Terms of use</h3>
          <ul>
            <li><b>Licence.</b> You may play Super Formula for personal, non-commercial fun. You may not sell the game, or present it as your own work.</li>
            <li><b>No warranty.</b> The game is provided “as is” and “as available”. It may have bugs, and saved data can be lost, for example if you clear your browser. To the fullest extent allowed by law, the project owner is not liable for indirect or consequential loss that comes from using the game.</li>
            <li><b>Fair play.</b> Do not use cheats, modified builds, or automation to harm other players or services, or to post fake lap times or disrupt online races.</li>
            <li><b>Changes.</b> These terms may change when the game changes. The date at the top shows the latest version.</li>
            <li><b>Consumer rights.</b> Nothing in these terms removes rights that you have under the consumer law of your country.</li>
            <li><b>Source and contact.</b> The source code and issue tracker are at <span class="legal-url">${REPO}</span>.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-privacy">
          <h3>3. Privacy policy (current version)</h3>
          <ul>
            <li><b>Optional account.</b> Solo play needs no account and no network service. Online features are off when the game is built without Firebase settings. When they are on, you may create an account with a username, email address and password. Firebase Authentication stores your email and a password hash. Your username is shown to other players. Your email is not shown to other players. Login uses your email address and password.</li>
            <li><b>Track Time leaderboard.</b> If you are logged in and set a clean lap in Track Time, the game stores your user id, circuit, best lap time, chosen driver, assists setting and the date. Your username is shown on the public board for that circuit.</li>
            <li><b>Online races.</b> While you are in a room, your username, chosen driver, live car position, the race start time and finish results are stored in Firebase Realtime Database under that room and are visible to the other players in that room. The room is removed when the last player leaves. Race results are not added to the Track Time leaderboard.</li>
            <li><b>Email verification.</b> When you sign up, Firebase Authentication sends a verification email. Your email address and the send time are stored in Firebase (<code>verifications/&lt;uid&gt;</code>) and in your browser so the game can show a 10-minute countdown. Firebase's link can stay valid for up to 1 hour. A verified email can always log in after the countdown ends. If the link does not work, ask for a new link. You can also ask the project owner to delete this verification record.</li>
            <li><b>No cookies, no tracking.</b> The game sets no cookies. It uses no analytics, advertising, fingerprinting, or cross-site trackers.</li>
            <li><b>Saved on your device.</b> The game uses your browser's local storage for your settings, progress and Track Time ghost laps (<code>superformula.save.v1</code>) and the pending verification timer (<code>superformula.verify.v1</code>). When you are logged in, the Firebase SDK keeps your login session in browser storage (local storage or IndexedDB). This storage is functional: it only lets the game remember your choices and your login. You can erase the save data in the game with <b>Settings → Reset saved data</b>, log out in the account page, or clear site data in your browser.</li>
            <li><b>Hosting.</b> The game is a static website served through GitHub Pages. GitHub may keep standard server logs (such as IP address and browser type) for security and operation under its own privacy statement. The project owner does not receive or combine these logs.</li>
            <li><b>Children.</b> Online accounts are not offered to children under 13 (or under 16 in the EEA and UK where applicable) without consent from a parent or guardian. Kids mode is a driving aid only and does not need an account.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-data">
          <h3>4. Online data: why, sharing and your rights</h3>
          <ul>
            <li><b>Why, and the lawful basis.</b> To provide accounts, email verification, leaderboards and online races (performance of a contract); to keep the game secure and fair, for example by limiting fake laps or room abuse (legitimate interests). Playing without an account stays possible.</li>
            <li><b>Controller and processor.</b> The project owner is the data controller for the game. Google Firebase (Google LLC) acts as a data processor for the project (authentication, database, email delivery and realtime data). The project owner chooses the Firebase project and its location. Data may be stored outside your country. Transfers use the safeguards required by law, such as the European Commission's Standard Contractual Clauses where they apply. See the Google privacy policy at <span class="legal-url">https://policies.google.com/privacy</span> and the Firebase privacy information at <span class="legal-url">https://firebase.google.com/support/privacy</span>.</li>
            <li><b>Sharing.</b> Your username, chosen driver, lap times and race positions are visible to other players as described in section 3. Personal data is not sold, and is not shared for cross-context behavioural advertising. No advertising is included.</li>
            <li><b>How long data is kept.</b> Account data (email and password hash), profile data (username), the verification record and Track Time laps are kept until you ask for deletion. Password hashes are held by Firebase Authentication and are never visible to the project owner. Online room data (usernames, chosen drivers, car positions, start time and finish results) is removed when the room is deleted, normally when the last player leaves. A room can stay in the database if every player disconnects without leaving; it is then removed on request. Race results are not added to the Track Time leaderboard. Verification links stop working after a short time; ask for a new link if needed. To delete your account and its data, open an issue at <span class="legal-url">${ISSUES}</span>. The project owner then deletes your account, profile, username claim, leaderboard laps and verification record.</li>
            <li><b>Security.</b> Access to the Firebase project is limited to the project owner and protected by Google account security and Firebase Realtime Database security rules. Only the data needed for the game is stored. The game includes only the public Firebase web-app settings, never an owner or admin key.</li>
            <li><b>Your rights.</b> Depending on where you live (for example under the GDPR and UK GDPR, or the CCPA/CPRA in California), you may have the right to know, access, correct, delete, or get a copy of your personal data; to object to or restrict processing; to withdraw consent; to opt out of the sale or sharing of personal data (the project does not sell personal data); and not to be treated unfairly for using your rights. The project does not sell or share personal data for behavioural advertising, and does not use it for decisions with legal or similar effects (automated decision-making or profiling). You may also complain to your local data protection authority. To use a right, open an issue at <span class="legal-url">${ISSUES}</span>. Do not post private data in a public issue; the project owner can reply there or give another contact method.</li>
            <li><b>Changes.</b> When online features or providers change, this policy will be updated with the exact data, purposes, provider details and contact information. The new version date will be shown in the game.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-cookies">
          <h3>5. Cookies and local storage</h3>
          <ul>
            <li><b>Cookies:</b> none.</li>
            <li><b>Browser storage (local storage / IndexedDB):</b> <code>superformula.save.v1</code> (settings, progress and ghost laps), <code>superformula.verify.v1</code> (pending email verification countdown), and the Firebase login session when you are signed in.</li>
            <li><b>Analytics or tracking storage:</b> none.</li>
            <li>You can clear the save data at any time with <b>Settings → Reset saved data</b>, log out in the account page to remove the login session, or clear site data in your browser.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-credits">
          <h3>6. Third-party components and credits</h3>
          <ul>
            <li><b>Barlow Condensed</b> — Copyright The Barlow Project Authors — SIL Open Font License 1.1.</li>
            <li><b>Inter</b> — Copyright The Inter Project Authors — SIL Open Font License 1.1.</li>
            <li><b>Google Firebase</b> and the <b>Firebase JavaScript SDK</b> — authentication, database, email delivery and realtime service — Google LLC is a data processor; the client library is Apache-2.0.</li>
            <li><b>Vite, TypeScript and Vitest</b> — build tools only, not part of the playable game — MIT and Apache-2.0 licences.</li>
            <li>Fonts are bundled with the game. No requests are sent to Google Fonts or other font services.</li>
            <li>Sound is generated in your browser with the Web Audio API. No third-party music or sound recordings are used. The mechanic voice uses your browser's built-in speech engine when available.</li>
            <li>The 2026 calendar and circuit details are based on publicly announced information and are included for play. They may not match later official changes.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-contact">
          <h3>7. Contact</h3>
          <p>For questions, data requests, or rights-holder requests, open an issue at <span class="legal-url">${ISSUES}</span>. This document is provided for transparency. It is not legal advice.</p>
        </section>
      </div>

      <div class="overlay-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="close-legal">${icon('check')}CLOSE</button>
      </div>
    </div>`;
}

/** One-line legal note for page footers. */
export const LEGAL_SHORT = 'Fan-made game. Not affiliated with Formula 1, the FIA or any team.';
