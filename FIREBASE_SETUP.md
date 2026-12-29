# Super Formula · Firebase setup guide

This guide sets up the online part of the game with **Firebase**:

- Accounts with **username, email and password**.
- **Email verification** before the first login. The game shows a **10-minute** countdown after it sends the link.
- **Track Time leaderboard** (best lap per player, per circuit). It is used only in Track Time.
- **Online races** in private rooms. Every player drives a 3-lap or 5-lap race on the same circuit and sees the other players' usernames.

The game works without Firebase. The online buttons show **“Not available right now”** until the values below are in the build.

> **Two things to know about Firebase.**
> 1. **Email link time.** Firebase’s own verification link lasts **1 hour** by default, and Firebase has **no setting** to change it. The game shows a **10-minute countdown** on the “Check your email” screen, saved in the database (`verifications/<uid>`). The email link opens the game directly, so the game verifies the email with Firebase and logs the player in. A verified email can always log in, even after the countdown ends; if the link is dead, ask for a new one. Make sure the game address (for example `veljustplay.github.io` and `super-formula-o421x6-preview.freebuff.site`) is in Firebase **Authentication → Settings → Authorized domains**.
> 2. **Login name.** Login uses your **email address** and password. Your **username** is still required at sign-up and is what other players see in races and on the leaderboard. Firebase cannot safely look up an email from a username without a paid server function, so the game does not offer username login.

---

## What you need

- A Google account (for Firebase): <https://console.firebase.google.com>
- About 10 minutes.
- The rules file in this repository: [`firebase/database.rules.json`](firebase/database.rules.json)

---

## Step 1 — Create the Firebase project

1. Open <https://console.firebase.google.com> and sign in with your Google account.
2. Click **Add project** (or **Create a project**).
3. Type a project name, for example `super-formula`.
4. Google Analytics is not needed. You can turn it off.
5. Click **Create project** and wait for it to finish.

## Step 2 — Register the game as a web app

1. On the project home page, click the **gear** icon → **Project settings**.
2. Open the **General** tab and scroll to **Your apps**.
3. Click the **Web** icon (`</>`).
4. Type a nickname, for example `super-formula-web`.
5. Click **Register app**.
6. Firebase shows a `firebaseConfig` box. Keep this page open. You will copy these values in Step 6:
   - `apiKey`
   - `authDomain`
   - `projectId`
   - `appId`
   - `databaseURL` (this one appears after Step 5, in the Realtime Database page)

## Step 3 — Turn on Email/Password sign-in

1. In the left menu, open **Build** → **Authentication**.
2. Click **Get started**.
3. Open the **Sign-in method** tab.
4. Click **Email/Password**.
5. Turn on **Email/Password** (the first switch). Leave **Email link (passwordless sign-in)** off.
6. Click **Save**.

## Step 4 — Allow your website addresses

Firebase only sends verification links back to approved addresses.

1. In **Authentication**, open the **Settings** tab.
2. Click **Authorized domains**.
3. Click **Add domain** and add `veljustplay.github.io`.
4. Click **Add domain** and add `super-formula-o421x6-preview.freebuff.site`.
5. `localhost` is normally already in the list. If not, add `localhost`.
6. Do not add `https://` or a path. Add only the domain name.

## Step 5 — Create the Realtime Database and rules

1. In the left menu, open **Build** → **Realtime Database**.
2. Click **Create Database**.
3. Pick a location near your players, then click **Next**.
4. Choose **Start in locked mode** and click **Enable**.
5. After the database opens, copy the URL shown at the top of the **Data** tab. It looks like `https://your-project-default-rtdb.firebaseio.com` or ends in `.firebasedatabase.app`. This is your `databaseURL`.
6. Open the **Rules** tab.
7. Open [`firebase/database.rules.json`](firebase/database.rules.json) from the project folder and copy all of it.
8. Paste it over the rules text in the Firebase console.
9. Click **Publish**.

These rules:
- Let everyone read the Track Time leaderboard and usernames.
- Let players write only their own profile, lap times and room data.
- Require a verified email for the leaderboard and online rooms.
- Keep only a player's fastest lap for each circuit.
- Limit laps to realistic times and rooms to 3 or 5 laps.

## Step 6 — Put the five values into the game

The game reads five values at build time. Copy each value from the Firebase console into the `.env` file (copy `.env.example`):

```env
VITE_FIREBASE_API_KEY=YOUR_API_KEY
VITE_FIREBASE_AUTH_DOMAIN=YOUR_PROJECT.firebaseapp.com
VITE_FIREBASE_DATABASE_URL=https://YOUR_PROJECT-default-rtdb.firebaseio.com
VITE_FIREBASE_PROJECT_ID=YOUR_PROJECT_ID
VITE_FIREBASE_APP_ID=YOUR_APP_ID
VITE_APP_NAME=Super Formula
VITE_APP_VERSION=1.0.0
```

- In Freebuff, save the five values in **Settings → Project settings → Secrets** with the exact variable names above. Then tell the agent they are saved. The agent writes them into `.env` and rebuilds, without showing the values.
- If you run the game on your own computer, copy `.env.example` to `.env` and fill in the values there.
- `.env` is ignored by git. Do not commit it and do not paste the values in chat.
- These values are the public web-app settings. They are safe in a browser build; the database rules protect the data.
- For local testing, run `npm run dev` and open `http://localhost:3000`.

## Step 7 — Build and publish the live game

The live site loads the files in `docs/`. They must be built after the values are in `.env`:

```bash
npm run build
```

Then publish again. In Freebuff, ask the agent to publish. The agent builds the site, deploys it, and starts the GitHub Pages publish workflow. Open the live game menu. The account page and online race page should now show the login form instead of “Not available right now”.

If the site still shows “Not available right now”, the build ran before the values were saved. Tell the agent to rebuild and publish again.

## Step 8 — Test everything

Use two browsers, or one normal window and one private window, with two different accounts.

1. **Sign up:** Menu → **Log in** → **Create account**. Enter a username, email and password. You should see “We sent a verification link… Open it within 10 minutes.”
2. **Check the countdown:** The screen shows a 10:00 countdown.
3. **Verify:** Open the email and click the link. Firebase shows a page that says your email is verified. Click **Continue** to return to the game. The game should log you in and show your username on the menu button.
4. **Link test:** Click the link in the email. The game should open, verify the email, and log you in. If the link is old or already used, the game shows a short message and you can press **Send a new link**.
5. **Login:** Log out, then log in with your email and password.
6. **Track Time leaderboard:** Menu → **Track Time**. The leaderboard is on the right. Start driving. Soft tyres are fixed; there is no lap limit, no tyre wear, no rain and no engineer radio. Open the pause menu and press **End run & save lap**. Your best clean lap is posted to the leaderboard. Each circuit has its own board.
7. **Online race:** Menu → **Online Race**. On account 1 click **Create room**, pick a circuit, and share the 5-letter code. On account 2 click **Join room** and enter the code. When both players are listed, the host clicks **Start race**. Both cars start at the same moment; the other player's username is shown above their car and in the race order panel.

### If something fails

| Message | What to do |
| --- | --- |
| “Not available right now” | The `.env` values are missing, wrong, or the site was not rebuilt after adding them. Check Step 6 and Step 7. |
| “This website address is not allowed in Firebase” | Add your game domain (without `https://` or a path) in **Authentication → Settings → Authorized domains** (Step 4). |
| “Firebase Database refused this action” | Publish `firebase/database.rules.json` in **Realtime Database → Rules** (Step 5), and make sure the player's email is verified. |
| “Firebase Realtime Database was not found” | Check `VITE_FIREBASE_DATABASE_URL` in `.env`. It must match the URL at the top of the **Realtime Database → Data** tab. |
| “Email sign-in is not turned on” | Turn on **Email/Password** in **Authentication → Sign-in method** (Step 3). |
| “Too many emails or attempts for now” | Wait a few minutes, then send a new link or try again. |
| “The Firebase API key is not valid” | Copy the values again from **Project settings → General → Your apps** (Step 2). |
| Verification link sends you to a wrong page | Check the **Authorized domains** in Step 4. |
| Online room says “Room not found” | Check the 5-letter code. Codes use letters and numbers but not I, O, 0 or 1. |
| Room needs two players | Open a second browser or private window with the second account and join with the same code. |
| Leaderboard is empty | It only fills after a logged-in player ends a Track Time run. Check the message on the Track Time result screen. |

## What is stored

- **Account:** email and password hash (Firebase Authentication), username (public profile), account id.
- **Verification window:** email and send time in `verifications/<uid>`. The game uses it for the 10-minute countdown.
- **Track Time:** your user id, circuit, fastest lap time, chosen driver, assists setting and date. Your username is shown on the public board.
- **Online races:** usernames, chosen drivers, live car positions, race start time and finish results are stored under `rooms/<CODE>` while you are in a room. The room is removed when the last player leaves. A room can stay in the database if every player disconnects without leaving; delete `rooms/<CODE>` in the Firebase console if that happens. Race results are not added to the Track Time leaderboard.
- **On your device:** settings, best laps and championship progress stay in your browser's local storage under `superformula.save.v1`. The verification countdown uses `superformula.verify.v1`. Firebase keeps the login session in local storage.

You can delete your own Track Time lap with the Firebase console if needed: open **Realtime Database → Data**, find `trackTime/<circuit>/<your uid>`, and delete that entry.

## Legal and privacy duties of the project owner

The game includes a **Legal & Privacy** page in the main menu. It is in [`src/ui/legal.ts`](src/ui/legal.ts) and is mirrored in [`LEGAL.md`](LEGAL.md). Version 1.3 covers:

- Fan-made notice and trademarks (not affiliated with Formula 1, the FIA, teams, drivers or circuits).
- Terms of use, fair play, no warranty, consumer rights, source and contact.
- Privacy policy: what is stored in Firebase Authentication and Realtime Database, why, who processes it (Google Firebase / Google LLC), sharing, retention, security and your rights.
- Children’s age limits, cookies (none) and browser storage, third-party credits, and contact.

As the project owner, you are the **data controller**. Before you open the online features to other players:

1. Make sure the contact in `LEGAL.md` and `src/ui/legal.ts` works for you. It is currently the GitHub issue tracker at `https://github.com/VelJustPlay/super-formula/issues`. Do not ask players to post private data in a public issue.
2. When a player asks for deletion, delete their data in the Firebase console:
   - **Authentication → Users:** delete the user account (removes the email, password hash and sign-in).
   - **Realtime Database → Data:** delete `profiles/<uid>`, `usernames/<username in lower case>`, `verifications/<uid>` and every `trackTime/<circuit>/<uid>`.
   - Do this promptly, and within the time the law requires (normally 1 month under the GDPR).
3. Delete old room data under `rooms/<CODE>` when asked, or when players report a room that did not close.
4. If you change the provider, the data you store, or the contact method, update `src/ui/legal.ts`, `LEGAL.md` and the version date, then rebuild and publish.
5. Snapshots of the database and Authentication user list are the only places account data is kept, so keep your Google account and Firebase project secure (use 2-step verification and do not share owner access).

The legal text is written for transparency and is not legal advice. If you run the game commercially or for a large audience, check your local rules (for example the GDPR, UK GDPR, US state privacy laws, or consumer law) with a qualified person.
