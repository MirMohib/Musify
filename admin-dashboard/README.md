# Musify Admin Console

Devices, Analytics, Insights, Health (API check + crash reports) and Control (remote app config).

## One-time setup

1. **Supabase SQL Editor**: run `supabase/dashboard_features.sql` once (after `schema.sql`).
   This removes the old password-based admin functions and adds the new tables and functions.
2. **Vercel → Project → Settings → Environment Variables** (then redeploy):

   | Name | Value |
   |---|---|
   | `ADMIN_USERNAME` | your login email |
   | `ADMIN_PASSWORD` | a new password, at least 12 characters |
   | `ADMIN_SESSION_SECRET` | optional: any long random string |
   | `SUPABASE_URL` | `https://<project>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API keys → **service_role / secret** key |
   | `MUSIC_API_URL` | optional fallback for the health check |

   The service role key must only ever live here. Never put it in the app or in git.

3. Publish the app changes with OTA: `npx eas-cli update --branch production --message "Remote config + analytics"`.

## Local development

Create `admin-dashboard/.env.local` (gitignored) with the same variables, then:

```bash
cd admin-dashboard && npm run dev   # http://localhost:4173
```

## Privacy

Plays, searches and health events are stored only as daily totals with no user or device id.
Crash reports contain the error message and stack only.
