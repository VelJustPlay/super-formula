# Super Formula — Legal, Privacy and Data Notice

Version 1.0 · Updated 29 December 2026

This file mirrors the in-game **Legal & Privacy** page (`src/ui/legal.ts`). Update both files when features or data use change.

## The short version

- Super Formula is a free **fan-made game**. It is not connected to Formula 1, the FIA, or any team.
- It has **no accounts, no ads and no tracking**. Nothing is sent to us in this version.
- Your settings and progress stay **on your device** in your browser's local storage.
- **Firebase is not connected now.** Section 4 sets out the data rules that will apply before any online feature is turned on.

## 1. Fan-made notice and trademarks

Super Formula is an unofficial, fan-made game. It is not affiliated with, sponsored by, or endorsed by Formula 1, Formula One Management, the FIA, or any racing team, driver, sponsor, or circuit operator.

"Formula 1", "F1", "FIA", team names, driver names, circuit names, logos and other marks belong to their owners. The game uses names and facts (such as circuit length and lap records) only to describe and identify real places and the 2026 season. It does not use official logos, photographs, television footage, radio audio, or music. All code, drawings, car designs, sound and text in the game are original work made for this fan project. No endorsement is claimed or implied.

## 2. Terms of use

- **Licence.** You may play Super Formula for personal, non-commercial fun. You may not sell the game, or present it as your own work.
- **No warranty.** The game is provided "as is" and "as available". It may have bugs, and saved data can be lost, for example if you clear your browser. To the fullest extent allowed by law, the project owner is not liable for indirect or consequential loss that comes from using the game.
- **Fair use.** Do not use cheats, modified builds, or automation to harm other players or services. Playing fairly is part of the fun.
- **Changes.** These terms may change when the game changes. The date at the top shows the latest version.
- **Consumer rights.** Nothing in these terms removes rights that you have under the consumer law of your country.
- **Source and contact.** The source code and issue tracker are at https://github.com/VelJustPlay/super-formula.

## 3. Privacy policy (current version)

- **No account, no server.** This version has no sign-in, no backend, and no online play.
- **No cookies, no tracking.** It sets no cookies. It uses no analytics, advertising, fingerprinting, or cross-site trackers.
- **Saved on your device only.** The game uses your browser's local storage under the key `superformula.save.v1`. It stores your settings (sound, mechanic voice, camera, racing line, rules, driver pace, driving assists), favourite driver and circuit, your personal best laps, and championship progress. This storage is functional: it only lets the game remember your choices. It stays on your device. You can erase it in the game with **Settings → Reset saved data**, or by clearing site data in your browser.
- **Hosting.** The game is a static website served through GitHub Pages. GitHub may keep standard server logs (such as IP address and browser type) for security and operation under its own privacy statement. The project owner does not receive or combine these logs.
- **Children.** This version collects no personal data, so it collects no personal data from children. Kids mode is a driving aid only.

## 4. Data rules for future online features (Firebase)

> **Firebase is not connected in this version.** The project plans to add Firebase later. This section sets out the rules that will apply before any online feature is switched on.

- **What would be collected (only when needed).** Account data: email address or user ID if you choose to sign in. Game profile: display name, chosen driver, championship progress, lap times and race results. Technical data: device type, browser, app version, approximate region from your IP address, and crash reports. Usage events (for example, screens opened and races finished) only if analytics is turned on.
- **Why, and the lawful basis.** To provide cloud saves and leaderboards (performance of a contract). To keep the game secure and fair (legitimate interests). To understand how the game is used and improve it (your consent, where the law requires it). You can withdraw consent at any time in Settings.
- **Consent first.** Non-essential collection such as analytics or personalised content will be off by default. The game will ask for clear permission before it starts. Playing without signing in will stay possible.
- **Children.** Online accounts and analytics will not be offered to children under 13 (or under 16 in the EEA and UK where applicable) without consent from a parent or guardian. Kids mode stays offline by default and does not send analytics.
- **Sharing.** Google Firebase would act as a data processor for the project. Personal data will not be sold, and will not be shared for cross-context behavioural advertising by default. If advertising is ever added, this policy will be updated and consent requested first.
- **Where data is stored.** Firebase may store data outside your country, including in the United States. Transfers will use the safeguards required by law, such as the European Commission's Standard Contractual Clauses and the EU–US Data Privacy Framework where it applies.
- **How long data is kept.** Account and cloud-save data is kept until you delete it, or until the account is inactive for 24 months. Analytics events are kept for up to 14 months. Crash reports are kept for up to 90 days.
- **Your rights.** Depending on where you live (for example under the GDPR and UK GDPR, or the CCPA/CPRA in California), you may have the right to know, access, correct, delete, or get a copy of your personal data; to object to or restrict processing; to withdraw consent; to opt out of the sale or sharing of personal data (the project does not sell personal data); and not to be treated unfairly for using your rights. You may also complain to your local data protection authority. To use a right, open an issue at https://github.com/VelJustPlay/super-formula/issues.
- **Security.** Access to Firebase projects would be limited to the project owner and protected by the provider's security features. Only the data needed for the game would be stored.
- **Changes.** Before Firebase or any other online service is enabled, this policy will be updated with the exact data, purposes, provider details and contact information. The new version date will be shown in the game.

## 5. Cookies and local storage

- **Cookies:** none.
- **Local storage:** one functional save file (`superformula.save.v1`) that keeps your game settings and progress on this device.
- **Analytics or tracking storage:** none.
- You can clear the save file at any time with **Settings → Reset saved data**, or with your browser's site-data controls.

## 6. Third-party components and credits

- **Barlow Condensed** — Copyright The Barlow Project Authors — SIL Open Font License 1.1.
- **Inter** — Copyright The Inter Project Authors — SIL Open Font License 1.1.
- **Vite, TypeScript and Vitest** — build tools only, not part of the playable game — MIT and Apache-2.0 licences.
- Fonts are bundled with the game. No requests are sent to Google Fonts or other font services.
- Sound is generated in your browser with the Web Audio API. No third-party music or sound recordings are used. The mechanic voice uses your browser's built-in speech engine when available.
- The 2026 calendar and circuit details are based on publicly announced information and are included for play. They may not match later official changes.

## 7. Contact

For questions, data requests, or rights-holder requests, open an issue at https://github.com/VelJustPlay/super-formula/issues. This document is provided for transparency. It is not legal advice.
