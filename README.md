# Ramdev Enterprise app

Mobile web app (installable on phone) for hisaab kitab and daily work of a ladies-wear job-work unit.

- Data: Supabase project `ramdev-enterprise` (Mumbai, ap-south-1). Login = username + password (username@ramdev.app internally).
- Many clients (businesses) can use the same app. Each business's data is fully separate (database row-level security on `business_id`).
- A new client signs up from the login page with a **sign-up code** (table `signup_codes`, column `uses_left`). Add or refill codes in Supabase.
- Owner sees everything of their business; helper/master see only their own entries, and only in their own khata.
- Khata 1 and Khata 2 are kept separate in every entry; the Report screen shows each khata and the total.

## Where to change things
| Change | File |
|---|---|
| Words in Hindi / Gujarati / English | `js/i18n.js` |
| Entry forms (fields, new entry types) | `js/forms.js` |
| Default kharchi, business name, language | `js/config.js` |
| Colours, sizes | `css/app.css` |
| Screens and calculations | `js/app.js` |

After a change, bump `?v=` in `index.html` so phones load the new files.

Android APK: built by GitHub Actions from `android/` on every push to main, published at the `apk-latest` release. The APK opens the website, so web changes need no new APK.

Designs & rates, karigar, expense types, khata and logins are edited inside the app (Settings).

## Who can do what

- **Owner (malik):** everything. Only the owner adds orders, dispatch, expenses/bills and vepari payments, sees money, and changes passwords.
- **Helper / master:** karigar ko diya, karigar se jama, cutting, kapda aaya, weekly kharchi, tasks, only in their own khata.
  They see orders of their khata read-only (pieces, no money) and only their own entries. No "change my password":
  the owner sets a new one from Settings > Logins. These limits are also enforced in the database (RLS).
- **Changing an entry (✎):** the owner can change any entry; a helper / master only their own entry, on the day it was made.
  Rate always comes from the design (re-read only if the design is changed), and each change records who and when (`updated_at`, `updated_by`).
- **Languages:** Hindi, Gujarati, Urdu (right to left) and English, chosen on the login page or in Settings, saved per phone.

## Admin (app maker)

- Login `parthadmin` is a super admin (table `super_admins`). After login it opens **All clients**: each client with owner login,
  logins, karigar, entries, last entry, photo space, and a **Switch client off / on** button. A switched-off client
  (`businesses.active = false`) cannot read or write anything (checked in `my_business()`, `is_owner()`, `is_member()`).
- **Sign-up codes**: make one code per new client (default 1 use), stop a code. Functions: `admin_overview`,
  `admin_set_active`, `admin_new_code`, `admin_code_uses` (all refuse anyone who is not a super admin).
- Test clients made by Claude are `hidden` and off.

## Free plan safety (no cost)

- **Nightly backup:** every night at 2:00 AM India time a `pg_cron` job (`ramdev-nightly-backup`) calls the
  `backup` edge function with a secret kept in Vault (`backup_key`). It saves every table as gzip JSON in the
  private storage bucket `backups`: `daily/` keeps 7 days, `monthly/` keeps the first backup of the last 12 months.
  No app user can read this bucket; restore is done by the developer from the Supabase dashboard.
- **Stay awake:** `.github/workflows/keepalive.yml` pings the database every 2 days so the free project does not pause.
- **Space meter:** Settings shows the owner how much of the 500 MB data and 1 GB photo space is used.
- **Photos** are shrunk in the browser to 1000 px, JPEG quality 0.6 (`shrink()` in `js/app.js`).
- Monthly Excel download from Settings is still the copy that stays with the client.
