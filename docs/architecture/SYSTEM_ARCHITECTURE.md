# MyTrack AI — System Architecture (Rule-Based Automation)

## 1. High-Level Architecture

```mermaid
flowchart TB
  subgraph Clients
    Web["Next.js Web App (App Router + PWA)"]
    Mobile["Expo React Native App (iOS & Android)"]
  end

  subgraph Shared["Shared Monorepo Packages"]
    Types["@mytrack/types"]
    Val["@mytrack/validation (Zod)"]
    Logic["@mytrack/business-logic (Rule Engine + Parsers + ICS)"]
    API["@mytrack/api (Supabase + Local SQLite Repository)"]
  end

  subgraph Backend["Backend & Persistence"]
    SupaAuth["Supabase Auth / Local Signed Session"]
    PG["PostgreSQL + RLS"]
    Edge["Supabase Edge Functions"]
    Storage["Supabase Storage (Private User Buckets)"]
  end

  subgraph External["Optional Free/OAuth Integrations"]
    Gmail["Google OAuth 2.0 / Gmail API"]
    GCal["Google Calendar API + .ics Import/Export"]
    GitHub["GitHub OAuth + Webhooks + Manual URL"]
    Unstop["Unstop (Gmail + Exports + Manual/URL)"]
    WhatsApp["WhatsApp (Android NotificationListener + Share + Manual Import)"]
  end

  Web --> API
  Mobile --> API
  API --> Val
  API --> Logic
  API --> SupaAuth
  API --> PG
  API --> Storage
  Edge --> PG
  Gmail --> Edge
  GCal --> Edge
  GitHub --> Edge
  WhatsApp --> Edge
  Unstop --> Edge
```

## 2. Core Architectural Principles
1. **Zero Paid API Keys & Zero AI Dependencies**: All task alerts, hackathon countdowns, project progress recalculations, email/message classifications, daily schedules, and weekly reports execute deterministically via `@mytrack/business-logic`.
2. **Strict Tenant Isolation**: Every user-owned table requires `user_id` and enforces Row Level Security (`auth.uid() = user_id`), including child tables verified against parent ownership.
3. **Approval-First Communication Inbox**: Extracted tasks, hackathon updates, career opportunities, and calendar events enter `automation_approvals` for explicit user approval, edit, or rejection. Conflicting dates across sources raise a visible conflict warning.
4. **UTC Storage, User-Timezone Display**: All timestamps are stored in UTC (`timestamptz`) and formatted in the user's selected IANA timezone (`Asia/Kolkata` by default).
