# Super Formula · Supabase setup guide

This guide sets up the online part of the game:

- Accounts with **username, email and password**.
- **Email verification** before the first login. The link expires after **10 minutes**.
- **Track Time leaderboard** (best lap per player, per circuit). It is used only in Track Time.
- **Online races** in private rooms. Every player drives a 3-lap race on the same circuit at the same time and sees the other players' usernames.

The game works without Supabase. The new buttons show a setup message until the two values below are in the build.

---

## What you need

- A free Supabase account: <https://supabase.com/dashboard>
- About 10 minutes.
- The SQL file in this repository: [`supabase/schema.sql`](supabase/schema.sql)

> **About email delivery on the free plan.** Supabase's built-in email sender is only for testing. It sends only to email addresses of your Supabase organization's team members, and it allows 2 emails per hour. For real players, add your own SMTP provider (for example Resend, Brevo, SendGrid or Postmark) in step 6. You can test first with the email address you use for Supabase.

---

## Step 1 — Create the Supabase project

1. Open <https://supabase.com/dashboard> and sign in.
2. Click **New project**.
3. Pick your organization, type a project name (for example `super-formula`), and create a strong **database password**. Save that password somewhere safe; the game does not need it.
4. Choose the region closest to your players and click **Create new project**.
5. Wait until the project finishes setting up (about 1–2 minutes).

## Step 2 — Create the tables, rules and functions

1. In the left sidebar of your project, click **SQL Editor**.
2. Click **New query**.
3. Open [`supabase/schema.sql`](supabase/schema.sql) from this repository and copy all of it into the editor.
4. Click **Run** (or press `Ctrl+Enter`). You should see **Success. No rows returned**.
5. If you see an error about `realtime.messages`, stop and check that your project is fully ready, then run the file again. You can run it more than once.

What this creates:

- `profiles`: public username for each account. Email addresses stay in Supabase Auth and are not shown to other players.
- `track_time_laps` and `track_time_leaderboard`: Track Time laps and the best lap per player per circuit.
- Row Level Security rules: players can add laps only for themselves; everyone can read the leaderboard; only logged-in users can use race rooms.
- `handle_new_user`: copies the username into `profiles` when someone signs up.
- `email_for_login`: lets a player log in with their username instead of their email.
- Privacy rules on the `race:*` Realtime channels so only logged-in players can join a race room.

## Step 3 — Turn on email confirmation and set the 10-minute expiry

1. In the left sidebar, open **Authentication** → **Sign In / Providers** (older dashboards call this **Providers**).
2. Click **Email** to open its settings.
3. Make sure **Enable email provider** (or **Enable sign ups**) is **on**.
4. Make sure **Confirm email** is **on**. This blocks login until the email is verified.
5. Find **Email OTP Expiration** and set it to **600** seconds (= 10 minutes).
   - This value controls how long the verification link is valid. The default is 3600 seconds (1 hour).
   - Do **not** change the confirmation email template to a 6-digit code. The game uses the default confirmation **link**.
6. Click **Save**.

> The game also shows a 10:00 countdown after sign-up. If the link is older than 10 minutes, Supabase rejects it and the game tells the player that the link expired.

## Step 4 — Set the game addresses (URLs)

1. In the left sidebar, open **Authentication** → **URL Configuration**.
2. Set **Site URL** to the live game address:
   `https://veljustplay.github.io/super-formula/`
3. Under **Redirect URLs**, click **Add URL** and add each address you use:
   - `https://veljustplay.github.io/super-formula/**`
   - `https://super-formula-o421x6-preview.freebuff.site/**` (the preview site)
   - `http://localhost:3000/**` (local development, optional)
4. Click **Save**.

When a player clicks the link in the verification email, Supabase sends them back to the game address, logs them in once, and the game shows their username in the menu.

## Step 5 — Copy the project URL and the publishable key

1. In the left sidebar, open **Project Settings** → **API** (some dashboards label it **API Keys**).
2. Copy the **Project URL**. It looks like `https://abcdefghijklm.supabase.co`.
3. Copy the **Publishable key** (it starts with `sb_publishable_`). The older **anon public** key also works.
4. **Never** copy the `service_role` key or any `secret` key into the game or into a file that is shared.

These two values are safe to use in a browser build. Row Level Security protects the data.

## Step 6 — (For real players) Add your own email sender

Do this when you want players outside your Supabase team to receive verification emails.

1. Create an account with an email provider such as [Resend](https://resend.com), Brevo, SendGrid or Postmark, and verify your sending domain or address.
2. In Supabase, open **Project Settings** → **Authentication** → **SMTP Settings** (some dashboards show **Authentication** → **Emails** → **SMTP Settings**).
3. Turn on **Enable custom SMTP** and enter the provider's **host**, **port**, **username**, **password**, and a **sender email** and **sender name**.
4. Click **Save**.
5. Go to **Authentication** → **Emails** → **Confirm signup** and check that the template still contains `{{ .ConfirmationURL }}`. The default template is correct. Do not replace it with a code-only template.

> On free projects created after 3 June 2026, the built-in email sender does not allow template edits. That is fine: the default confirmation link template works with this game.

## Step 7 — Give the two values to the game build

The game reads the two values at **build time**. Create or edit the `.env` file in the project root:

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_YOUR_KEY_HERE
VITE_APP_NAME=Super Formula
VITE_APP_VERSION=1.0.0
```

- `.env` is ignored by git. Do not commit it.
- You can also set `VITE_SUPABASE_PUBLISHABLE_KEY` instead of `VITE_SUPABASE_ANON_KEY`; both names work.
- For local testing run `npm run dev` and open `http://localhost:3000`.

### Put the values into the live game

The live site loads the files in `docs/`. They must be built with the two values present:

```bash
npm run build
```

Then publish again (ask the agent to publish, or use your normal release flow). After publishing, open the game menu. The account button should now open the login page instead of the setup message.

## Step 8 — Test everything

Use two browsers or one normal window and one private window, with **two different accounts**.

1. **Sign up:** Menu → **Log in** → **Create account**. Enter a username, email and password. You should see "Open the link within 10 minutes".
2. **Verify:** Open the email and click the link. The game opens, logs you in and shows your username on the menu button.
3. **Expired link test (optional):** Wait more than 10 minutes before clicking a link. The game should say the link expired.
4. **Login:** Log out, then log in with the email **or** the username, plus your password.
5. **Track Time leaderboard:** Menu → **Track Time**. The leaderboard is on the right. Start a run, finish the 3 laps, and your best lap is saved. Change the circuit with the selector; each circuit has its own board.
6. **Online race:** Menu → **Online Race**. On account 1 click **Create room**, pick a circuit, and share the 5-letter code. On account 2 click **Join room** and enter the code. When both players are listed, the host clicks **Start race**. Both cars start at the same moment; the other player's username is shown above their car and in the race order panel.

### If something fails

| Message | What to do |
| --- | --- |
| "Online accounts are not set up yet" | `.env` is missing the URL or key, or the site was not rebuilt after adding them. Check step 7. |
| "The database tables are missing" | Run `supabase/schema.sql` again in the SQL Editor (step 2). |
| "The built-in Supabase email service can only send test mail to team members" | Add your own SMTP sender (step 6), or test with the email of your Supabase account. |
| "Too many emails for now" | Supabase allows one email per 60 seconds and, on the built-in sender, 2 per hour. Wait and resend. |
| Verification link sends you to a wrong page or `localhost` | Check the **Site URL** and **Redirect URLs** in step 4, and add the exact address you are using. |
| Online room says "Could not connect" | Run the Realtime part of `supabase/schema.sql` again, and make sure Realtime is enabled for the project (it is on by default). |
| Room needs two players | Open a second browser or private window with the second account and join with the same room code. |
| Leaderboard is empty | It is public, but it only fills after a logged-in player finishes a Track Time run. Check your login and the Track Time result message. |

## What is stored

- **Account:** email and password hash (Supabase Auth), username (public profile), account id.
- **Track Time:** your user id, circuit, lap time, chosen driver, assists setting and date. Your username is shown on the public board.
- **Online races:** usernames, chosen drivers and live car positions travel through Supabase Realtime while you are in a room. Race positions are not saved to the database.
- **On your device:** settings, best laps and championship progress remain in your browser's local storage.

You can delete your own Track Time laps with SQL if needed:

```sql
delete from public.track_time_laps where user_id = auth.uid();
```
