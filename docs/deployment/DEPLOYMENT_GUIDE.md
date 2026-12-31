# MyTrack AI — Deployment Guide (Zero Paid API Keys)

## 1. Supabase Free-Tier Backend Setup
1. Create a free Supabase project (or self-host local PostgreSQL).
2. Run SQL migrations in exact numeric order (`supabase/migrations/0001_*.sql` through `0009_*.sql`) via Supabase CLI (`supabase db push`) or the SQL Editor.
3. Deploy Edge Functions (`sync-gmail`, `daily-briefing`, `github-webhook`, `whatsapp-webhook`):
   ```bash
   supabase functions deploy sync-gmail
   supabase functions deploy daily-briefing
   supabase functions deploy github-webhook
   supabase functions deploy whatsapp-webhook
   ```
4. Set Edge Function secrets (`TOKEN_ENCRYPTION_KEY`, `AUTOMATION_CRON_SECRET`, `GITHUB_WEBHOOK_SECRET`, `META_APP_SECRET`, `META_WHATSAPP_VERIFY_TOKEN`).

## 2. Vercel Web Deployment (`apps/web`)
1. Connect `https://github.com/ShanmugapriyanMA777/my-track-ai.git` to Vercel.
2. Set **Root Directory** to `apps/web` (with **Include source files outside of the Root Directory** enabled, which is Vercel's default for monorepo workspaces). Node.js `22.x` is pinned via `engines`.
3. Add environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_APP_URL` (`https://<your-project>.vercel.app`)
   - `NEXT_PUBLIC_DEFAULT_TIMEZONE` (`Asia/Kolkata`)
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (and optionally `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
   - `TOKEN_ENCRYPTION_KEY` (64 hex chars / 32 bytes)
   - Optional OAuth keys (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`).
   - Do **not** copy `GOOGLE_REDIRECT_URI=http://localhost:3000/...` into Vercel; leave `GOOGLE_REDIRECT_URI` unset (or set to `https://<your-project>.vercel.app/api/integrations/google/callback`) so OAuth automatically targets your Vercel HTTPS domain.
4. Register `https://<your-project>.vercel.app/api/integrations/google/callback` in Google Cloud Console (**Authorized redirect URIs**) and `https://<your-project>.vercel.app/api/auth/callback` in Supabase (**Authentication -> URL Configuration -> Redirect URLs**).

## 3. Expo Mobile Build (`apps/mobile`)
1. Configure `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
2. Build Android/iOS binaries with Expo EAS (`eas build --platform android` / `ios`) or run locally via `expo run:android`.
3. On Android, users can optionally enable **Notification Access** for MyTrack in system settings for permitted WhatsApp alert extraction, or use native Android **Share** directly into MyTrack.
