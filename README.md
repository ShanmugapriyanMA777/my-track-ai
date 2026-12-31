# MyTrack AI

**Your Life. Your Goals. One Rule-Driven Track.**

MyTrack AI is a centralized personal operating system for managing daily planning, hackathons, engineering projects, education, career applications, personal health & fitness, finance & budgets, goals & habits, rule-based automation, and unified communication triage — built with **zero paid API keys** and **deterministic programming logic**.

## Monorepo Architecture

```text
mytrack-ai/
├── apps/
│   ├── web/         # Next.js 16 App Router, TypeScript, Tailwind CSS, PWA
│   └── mobile/      # Expo React Native, Expo Router, Notifications, Android Share & NotificationListener
├── packages/
│   ├── types/           # Shared domain types and enums
│   ├── validation/      # Zod validation schemas & input sanitization
│   ├── business-logic/  # Rule-based automation engine, productivity score, streaks, dedup, conflict detection, ICS & finance math
│   ├── api/             # Supabase & Local SQLite repository + AES-256-GCM token encryption
│   └── ui/              # Shared design tokens & currency/status formatters
├── supabase/
│   ├── migrations/      # 0001–0009 PostgreSQL migrations (RLS, storage, AI cleanup)
│   ├── functions/       # Edge Functions (sync-gmail, daily-briefing, github-webhook, whatsapp-webhook)
│   └── seed/            # Optional manual seed template
├── docs/                # Architecture, database, integrations, security, deployment, user guide
└── tests/               # Vitest automated test suite
```

## Quick Start (Local Development)

1. Copy `.env.example` to `apps/web/.env.local` (or leave Supabase unset to run in persistent Local SQLite Workspace mode with multi-user tenant isolation).
2. Install dependencies and verify:
   ```bash
   npm install
   npm run typecheck
   npm test
   npm run build
   ```
3. Start the web app:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.
