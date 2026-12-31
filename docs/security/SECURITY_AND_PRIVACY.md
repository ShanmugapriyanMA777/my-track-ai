# MyTrack AI — Security & Privacy Architecture

## 1. Tenant Isolation & Authorization
- **PostgreSQL Row Level Security (RLS)**: Enabled on every user-owned table in `supabase/migrations/0008_rls_and_storage.sql`. Both direct user tables and child tables (`hackathon_rounds`, `project_tasks`, `integration_permissions`) validate `auth.uid() = user_id` and parent ownership.
- **Deterministic Business Logic**: No third-party LLM API calls or arbitrary SQL generation exist anywhere in the codebase.
- **Health Privacy Separation**: Personal health records (`health_logs`, `nutrition_logs`, `water_logs`, `workouts`, `sleep_logs`) default to `health_privacy_locked = true`, preventing disclosure on the Overview dashboard until explicitly unlocked by the user.

## 2. Token Encryption & OAuth 2.0
- OAuth access and refresh tokens are handled server-side only and encrypted at rest using **AES-256-GCM** (`encryptSecret` / `decryptSecret` with `TOKEN_ENCRYPTION_KEY`).
- Refresh tokens and secret keys are never returned to client API responses or exposed with `NEXT_PUBLIC_` prefixes.
- Google OAuth requests minimum read-only scopes (`gmail.readonly`, `calendar.readonly`) and validates CSRF `state` cookies.

## 3. Untrusted Content Isolation
- Imported emails, Unstop notifications, GitHub payloads, and shared WhatsApp text are sanitized via `sanitizeUntrustedText` before rule-based parsing and storage.
- External events can only propose items into `automation_approvals` and cannot perform irreversible external actions automatically.

## 4. Webhook Verification, Rate Limiting & Data Rights
- GitHub and Meta WhatsApp Business webhooks enforce HMAC-SHA256 verification (`x-hub-signature-256`) using `crypto.timingSafeEqual`.
- API endpoints enforce sliding-window rate limiting (`checkRateLimit`).
- Users can disconnect any integration, export all personal records as JSON (`/api/export`), or permanently delete their account and all child records (`/api/profile` `DELETE`).
