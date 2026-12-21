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
