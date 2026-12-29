import { icon } from './icons';

export const LEGAL_UPDATED = '29 December 2026';
export const LEGAL_VERSION = '1.0';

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
          <p>The rules of the game, how your data is handled, and what will apply before Firebase or any online feature is added.</p>
        </div>
        <button class="overlay-close icon-btn" type="button" data-action="close-legal" aria-label="Close legal">${icon('close')}</button>
      </header>

      <div class="legal-body">
        <section class="legal-summary">
          <b>The short version</b>
          <ul>
            <li>Super Formula is a free <b>fan-made game</b>. It is not connected to Formula 1, the FIA, or any team.</li>
            <li>It has <b>no accounts, no ads and no tracking</b>. Nothing is sent to us in this version.</li>
            <li>Your settings and progress stay <b>on your device</b> in your browser's local storage.</li>
            <li><b>Firebase is not connected now.</b> Section 4 sets out the data rules that will apply before any online feature is turned on.</li>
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
            <li><b>Fair use.</b> Do not use cheats, modified builds, or automation to harm other players or services. Playing fairly is part of the fun.</li>
            <li><b>Changes.</b> These terms may change when the game changes. The date at the top shows the latest version.</li>
            <li><b>Consumer rights.</b> Nothing in these terms removes rights that you have under the consumer law of your country.</li>
            <li><b>Source and contact.</b> The source code and issue tracker are at <span class="legal-url">${REPO}</span>.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-privacy">
          <h3>3. Privacy policy (current version)</h3>
          <ul>
            <li><b>No account, no server.</b> This version has no sign-in, no backend, and no online play.</li>
            <li><b>No cookies, no tracking.</b> It sets no cookies. It uses no analytics, advertising, fingerprinting, or cross-site trackers.</li>
            <li><b>Saved on your device only.</b> The game uses your browser's local storage under the key <code>superformula.save.v1</code>. It stores your settings (sound, mechanic voice, camera, racing line, rules, driver pace, driving assists), favourite driver and circuit, your personal best laps, and championship progress. This storage is functional: it only lets the game remember your choices. It stays on your device. You can erase it in the game with <b>Settings → Reset saved data</b>, or by clearing site data in your browser.</li>
            <li><b>Hosting.</b> The game is a static website served through GitHub Pages. GitHub may keep standard server logs (such as IP address and browser type) for security and operation under its own privacy statement. The project owner does not receive or combine these logs.</li>
            <li><b>Children.</b> This version collects no personal data, so it collects no personal data from children. Kids mode is a driving aid only.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-data">
          <h3>4. Data rules for future online features (Firebase)</h3>
          <p class="legal-callout">${icon('info')}<span><b>Firebase is not connected in this version.</b> The project plans to add Firebase later. This section sets out the rules that will apply before any online feature is switched on.</span></p>
          <ul>
            <li><b>What would be collected (only when needed).</b> Account data: email address or user ID if you choose to sign in. Game profile: display name, chosen driver, championship progress, lap times and race results. Technical data: device type, browser, app version, approximate region from your IP address, and crash reports. Usage events (for example, screens opened and races finished) only if analytics is turned on.</li>
            <li><b>Why, and the lawful basis.</b> To provide cloud saves and leaderboards (performance of a contract). To keep the game secure and fair (legitimate interests). To understand how the game is used and improve it (your consent, where the law requires it). You can withdraw consent at any time in Settings.</li>
            <li><b>Consent first.</b> Non-essential collection such as analytics or personalised content will be off by default. The game will ask for clear permission before it starts. Playing without signing in will stay possible.</li>
            <li><b>Children.</b> Online accounts and analytics will not be offered to children under 13 (or under 16 in the EEA and UK where applicable) without consent from a parent or guardian. Kids mode stays offline by default and does not send analytics.</li>
            <li><b>Sharing.</b> Google Firebase would act as a data processor for the project. Personal data will not be sold, and will not be shared for cross-context behavioural advertising by default. If advertising is ever added, this policy will be updated and consent requested first.</li>
            <li><b>Where data is stored.</b> Firebase may store data outside your country, including in the United States. Transfers will use the safeguards required by law, such as the European Commission's Standard Contractual Clauses and the EU–US Data Privacy Framework where it applies.</li>
            <li><b>How long data is kept.</b> Account and cloud-save data is kept until you delete it, or until the account is inactive for 24 months. Analytics events are kept for up to 14 months. Crash reports are kept for up to 90 days.</li>
            <li><b>Your rights.</b> Depending on where you live (for example under the GDPR and UK GDPR, or the CCPA/CPRA in California), you may have the right to know, access, correct, delete, or get a copy of your personal data; to object to or restrict processing; to withdraw consent; to opt out of the sale or sharing of personal data (the project does not sell personal data); and not to be treated unfairly for using your rights. You may also complain to your local data protection authority. To use a right, open an issue at <span class="legal-url">${ISSUES}</span>.</li>
            <li><b>Security.</b> Access to Firebase projects would be limited to the project owner and protected by the provider's security features. Only the data needed for the game would be stored.</li>
            <li><b>Changes.</b> Before Firebase or any other online service is enabled, this policy will be updated with the exact data, purposes, provider details and contact information. The new version date will be shown in the game.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-cookies">
          <h3>5. Cookies and local storage</h3>
          <ul>
            <li><b>Cookies:</b> none.</li>
            <li><b>Local storage:</b> one functional save file (<code>superformula.save.v1</code>) that keeps your game settings and progress on this device.</li>
            <li><b>Analytics or tracking storage:</b> none.</li>
            <li>You can clear the save file at any time with <b>Settings → Reset saved data</b>, or with your browser's site-data controls.</li>
          </ul>
        </section>

        <section class="legal-section" id="legal-credits">
          <h3>6. Third-party components and credits</h3>
          <ul>
            <li><b>Barlow Condensed</b> — Copyright The Barlow Project Authors — SIL Open Font License 1.1.</li>
            <li><b>Inter</b> — Copyright The Inter Project Authors — SIL Open Font License 1.1.</li>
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
