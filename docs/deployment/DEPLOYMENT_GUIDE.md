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
1. Connect the GitHub repository to Vercel.
2. Set Root Directory to `apps/web` (or configure monorepo build command `npm run build` from root).
3. Add environment variables from `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `TOKEN_ENCRYPTION_KEY`
   - Optional OAuth keys (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`). Zero paid LLM keys required.
4. Update `GOOGLE_REDIRECT_URI` and `GITHUB_REDIRECT_URI` to your production HTTPS domain.

## 3. Expo Mobile Build (`apps/mobile`)
1. Configure `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
2. Build Android/iOS binaries with Expo EAS (`eas build --platform android` / `ios`) or run locally via `expo run:android`.
3. On Android, users can optionally enable **Notification Access** for MyTrack in system settings for permitted WhatsApp alert extraction, or use native Android **Share** directly into MyTrack.
