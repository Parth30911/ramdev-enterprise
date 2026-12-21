# Ramdev Enterprise app

Mobile web app (installable on phone) for hisaab kitab and daily work of a ladies-wear job-work unit.

- Data: Supabase project `ramdev-enterprise` (Mumbai, ap-south-1). Login = username + password (username@ramdev.app internally).
- Owner sees everything; helper/master see only their own entries (database row-level security).

## Where to change things
| Change | File |
|---|---|
| Words in Hindi / Gujarati / English | `js/i18n.js` |
| Entry forms (fields, new entry types) | `js/forms.js` |
| Default kharchi, business name, language | `js/config.js` |
| Colours, sizes | `css/app.css` |
| Screens and calculations | `js/app.js` |

After a change, bump `?v=` in `index.html` so phones load the new files.

Designs & rates, karigar, expense types, khata and logins are edited inside the app (Settings).
