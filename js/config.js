// ===== Ramdev Enterprise: settings =====
// Cloud database (Supabase). The publishable key is safe to keep here:
// every table is protected by row-level security rules in the database.
window.APP_CONFIG = {
  SUPABASE_URL: 'https://gtqbaidgqiyptoaxvoub.supabase.co',
  SUPABASE_KEY: 'sb_publishable_zWrCz8S6S-1Zw3ERrA7h-g_U1RZgvwB',
  LOGIN_DOMAIN: 'ramdev.app',      // username -> username@ramdev.app (never a real mailbox)
  DEFAULT_LANG: 'hi',              // hi | gu | en
  DEFAULT_KHARCHI: 1500,           // weekly kharchi per karigar (Sunday)
  BUSINESS_NAME: 'Ramdev Enterprise'
};
