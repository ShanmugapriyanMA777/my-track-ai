# MyTrack AI — Integrations Setup Guide

MyTrack AI never fabricates successful OAuth connections, never requests external account passwords, and never scrapes login-protected pages. Each provider operates strictly with minimum required OAuth scopes or supported OS/API mechanisms.

## 1. Gmail Integration (OAuth 2.0 + Incremental History Sync + Android Notifications)
- **Scopes**: `https://www.googleapis.com/auth/gmail.readonly` (read-only; MyTrack AI never sends, modifies, or deletes emails).
- **OAuth Sync Setup**:
  1. Create a Google Cloud Project and enable the **Gmail API**.
  2. Configure the OAuth Consent Screen and create Web OAuth Client credentials.
  3. Add authorized redirect URI: `http://localhost:3000/api/integrations/google/callback` (and your Vercel production callback URL).
  4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `TOKEN_ENCRYPTION_KEY` in `.env.local`.
  5. Clicking **Sync Now** executes `users.history.list` (incremental cursor stored in `sync_cursors`) or `users.messages.list`, refreshes expired tokens via AES-256-GCM encrypted `refresh_token`, filters relevant hackathon/education/career/project emails, and queues pending items in the Communication Inbox.
- **Supported Alternatives (Zero OAuth / Zero Paid API Keys)**:
  - **Android Gmail Notifications**: On Android builds (`apps/mobile`), granting Notification Access allows `MyTrackNotificationListenerService` to forward accessible `com.google.android.gm` notification previews to `/api/inbox` without requiring Google Cloud OAuth credentials.
  - **Manual Import / Share**: Paste email confirmation text or share a message directly into the **Communication Inbox** to run rule-based parsing and conflict checks locally.

## 2. Unstop Opportunity Tracking
- Unstop does not expose a general-purpose consumer OAuth API for personal account synchronization.
- MyTrack AI explicitly avoids credential scraping or bypassing login protections.
- **Supported Sources**:
  1. Gmail notifications from Unstop (`noreply@unstop.com` / Unstop event alerts).
  2. User-authorized JSON/CSV/text exports uploaded in the Communication Inbox or Integrations Center.
  3. User-shared Unstop opportunity URLs and manual entries.
- Every record preserves its exact `source_type` (`gmail_extraction`, `imported_file`, `manual_entry`, or `official_api`).

## 3. WhatsApp Integration (Honest Platform Capabilities)
1. **Android NotificationListenerService (Personal WhatsApp)**:
   - Implemented in `apps/mobile/plugins/withAndroidWhatsAppIntegration.js` + `NotificationBridge.ts`.
   - Requires explicit user permission in Android Settings -> Notification Access.
   - Captures ONLY accessible notification previews when permitted; never bypasses end-to-end encryption or reads local WhatsApp SQLite databases.
2. **Android Share-to-App Target**:
   - Registered via `ACTION_SEND` (`text/plain`) intent filter in `apps/mobile`.
   - Users share any WhatsApp message or link directly to MyTrack AI -> preview -> AI classification -> approve before saving.
3. **Meta WhatsApp Business Cloud API (Optional — Business Accounts Only)**:
   - Uses official Meta webhook verification (`X-Hub-Signature-256`) via `supabase/functions/whatsapp-webhook` and `/api/webhooks/whatsapp`.
   - Strictly separated from personal WhatsApp notifications.

## 4. Google Calendar
- **Scopes**: `https://www.googleapis.com/auth/calendar.readonly` (or `calendar.events` if two-way event creation is explicitly approved by the user).
- Detects scheduling conflicts before adding new extracted deadlines.

## 5. GitHub
- **OAuth**: `read:user repo` (or fine-grained read access).
- **Webhooks**: Real HMAC-SHA256 signature verification (`x-hub-signature-256`) via `/api/webhooks/github` and `supabase/functions/github-webhook`.
