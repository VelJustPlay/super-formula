# Super Formula — Legal, Privacy and Data Notice

Version 1.3 · Updated 29 December 2026

This file mirrors the in-game **Legal & Privacy** page (`src/ui/legal.ts`). Update both files when features or data use change.

## The short version

- Super Formula is a free **fan-made game**. It is not connected to Formula 1, the FIA, or any team.
- It has **no ads and no tracking**. Solo play sends nothing to us.
- You can play **without an account**. If you create one, you give a **username, email and password**. You must verify your email (the game gives the link a **10-minute** window) before your first login. Login uses your email address and password; your username is shown in the game.
- Accounts, the Track Time leaderboard and online races use **Google Firebase** (Google LLC) as the data processor. Email addresses are not shown to other players.
- Your settings and progress stay **on your device** in your browser's local storage.

## 1. Fan-made notice and trademarks

Super Formula is an unofficial, fan-made game. It is not affiliated with, sponsored by, or endorsed by Formula 1, Formula One Management, the FIA, or any racing team, driver, sponsor, or circuit operator.

"Formula 1", "F1", "FIA", team names, driver names, circuit names, logos and other marks belong to their owners. The game uses names and facts (such as circuit length and lap records) only to describe and identify real places and the 2026 season. It does not use official logos, photographs, television footage, radio audio, or music. All code, drawings, car designs, sound and text in the game are original work made for this fan project. No endorsement is claimed or implied.

## 2. Terms of use

- **Licence.** You may play Super Formula for personal, non-commercial fun. You may not sell the game, or present it as your own work.
- **No warranty.** The game is provided "as is" and "as available". It may have bugs, and saved data can be lost, for example if you clear your browser. To the fullest extent allowed by law, the project owner is not liable for indirect or consequential loss that comes from using the game.
- **Fair play.** Do not use cheats, modified builds, or automation to harm other players or services, or to post fake lap times or disrupt online races.
- **Changes.** These terms may change when the game changes. The date at the top shows the latest version.
- **Consumer rights.** Nothing in these terms removes rights that you have under the consumer law of your country.
- **Source and contact.** The source code and issue tracker are at https://github.com/VelJustPlay/super-formula.

## 3. Privacy policy (current version)

- **Optional account.** Solo play needs no account and no network service. Online features are off when the game is built without Firebase settings. When they are on, you may create an account with a username, email address and password. Firebase Authentication stores your email and a password hash. Your username is shown to other players. Your email is not shown to other players. Login uses your email address and password.
- **Track Time leaderboard.** If you are logged in and finish a Track Time run, the game stores your user id, circuit, best lap time, chosen driver, assists setting and the date. Your username is shown on the public board for that circuit.
- **Online races.** While you are in a room, your username, chosen driver, live car position, the race start time and finish results are stored in Firebase Realtime Database under that room and are visible to the other players in that room. The room is removed when the last player leaves. Race results are not added to the Track Time leaderboard.
- **Email verification.** When you sign up, Firebase Authentication sends a verification email. The game gives the link a 10-minute window: your email address and the send time are stored in Firebase (`verifications/<uid>`) and in your browser so the game can show the countdown and refuse a late login. Firebase's own link can stay valid for up to 1 hour, but the game does not log you in after the 10-minute window. If the link is clicked late, the game asks for a new link first. You can also ask the project owner to delete this verification record.
- **No cookies, no tracking.** The game sets no cookies. It uses no analytics, advertising, fingerprinting, or cross-site trackers.
- **Saved on your device.** The game uses your browser's local storage for your settings and progress (`superformula.save.v1`) and the pending verification timer (`superformula.verify.v1`). When you are logged in, the Firebase SDK keeps your login session in browser storage (local storage or IndexedDB). This storage is functional: it only lets the game remember your choices and your login. You can erase the save data in the game with **Settings → Reset saved data**, log out in the account page, or clear site data in your browser.
- **Hosting.** The game is a static website served through GitHub Pages. GitHub may keep standard server logs (such as IP address and browser type) for security and operation under its own privacy statement. The project owner does not receive or combine these logs.
- **Children.** Online accounts are not offered to children under 13 (or under 16 in the EEA and UK where applicable) without consent from a parent or guardian. Kids mode is a driving aid only and does not need an account.

## 4. Online data: why, sharing and your rights

- **Why, and the lawful basis.** To provide accounts, email verification, leaderboards and online races (performance of a contract); to keep the game secure and fair, for example by limiting fake laps or room abuse (legitimate interests). Playing without an account stays possible.
- **Controller and processor.** The project owner is the data controller for the game. Google Firebase (Google LLC) acts as a data processor for the project (authentication, database, email delivery and realtime data). The project owner chooses the Firebase project and its location. Data may be stored outside your country. Transfers use the safeguards required by law, such as the European Commission's Standard Contractual Clauses where they apply. See the Google privacy policy at https://policies.google.com/privacy and the Firebase privacy information at https://firebase.google.com/support/privacy.
- **Sharing.** Your username, chosen driver, lap times and race positions are visible to other players as described in section 3. Personal data is not sold, and is not shared for cross-context behavioural advertising. No advertising is included.
- **How long data is kept.** Account data (email and password hash), profile data (username), the verification record and Track Time laps are kept until you ask for deletion. Password hashes are held by Firebase Authentication and are never visible to the project owner. Online room data (usernames, chosen drivers, car positions, start time and finish results) is removed when the room is deleted, normally when the last player leaves. A room can stay in the database if every player disconnects without leaving; it is then removed on request. Race results are not added to the Track Time leaderboard. The game refuses verification links after 10 minutes. To delete your account and its data, open an issue at https://github.com/VelJustPlay/super-formula/issues. The project owner then deletes your account, profile, username claim, leaderboard laps and verification record.
- **Security.** Access to the Firebase project is limited to the project owner and protected by Google account security and Firebase Realtime Database security rules. Only the data needed for the game is stored. The game includes only the public Firebase web-app settings, never an owner or admin key.
- **Your rights.** Depending on where you live (for example under the GDPR and UK GDPR, or the CCPA/CPRA in California), you may have the right to know, access, correct, delete, or get a copy of your personal data; to object to or restrict processing; to withdraw consent; to opt out of the sale or sharing of personal data (the project does not sell personal data); and not to be treated unfairly for using your rights. The project does not sell or share personal data for behavioural advertising, and does not use it for decisions with legal or similar effects (automated decision-making or profiling). You may also complain to your local data protection authority. To use a right, open an issue at https://github.com/VelJustPlay/super-formula/issues. Do not post private data in a public issue; the project owner can reply there or give another contact method.
- **Changes.** When online features or providers change, this policy will be updated with the exact data, purposes, provider details and contact information. The new version date will be shown in the game.

## 5. Cookies and local storage

- **Cookies:** none.
- **Browser storage (local storage / IndexedDB):** `superformula.save.v1` (settings and progress), `superformula.verify.v1` (pending email verification countdown), and the Firebase login session when you are signed in.
- **Analytics or tracking storage:** none.
- You can clear the save data at any time with **Settings → Reset saved data**, log out in the account page to remove the login session, or clear site data in your browser.

## 6. Third-party components and credits

- **Barlow Condensed** — Copyright The Barlow Project Authors — SIL Open Font License 1.1.
- **Inter** — Copyright The Inter Project Authors — SIL Open Font License 1.1.
- **Google Firebase** and the **Firebase JavaScript SDK** — authentication, database, email delivery and realtime service — Google LLC is a data processor; the client library is Apache-2.0.
- **Vite, TypeScript and Vitest** — build tools only, not part of the playable game — MIT and Apache-2.0 licences.
- Fonts are bundled with the game. No requests are sent to Google Fonts or other font services.
- Sound is generated in your browser with the Web Audio API. No third-party music or sound recordings are used. The mechanic voice uses your browser's built-in speech engine when available.
- The 2026 calendar and circuit details are based on publicly announced information and are included for play. They may not match later official changes.

## 7. Contact

For questions, data requests, or rights-holder requests, open an issue at https://github.com/VelJustPlay/super-formula/issues. This document is provided for transparency. It is not legal advice.
