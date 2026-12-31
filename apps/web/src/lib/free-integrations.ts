import { getIntegrationConfigStatus } from '@mytrack/api';

export interface FreeIntegrationCapability {
  provider: 'gmail' | 'unstop' | 'whatsapp' | 'google_calendar' | 'github';
  requiresPaidApiKey: false;
  oauthConfigured: boolean;
  offlineOrManualFallback: string;
  ruleBasedPipeline: string;
}

export function getFreeIntegrationCapabilities(): FreeIntegrationCapability[] {
  const cfg = getIntegrationConfigStatus();
  return [
    {
      provider: 'gmail',
      requiresPaidApiKey: false,
      oauthConfigured: cfg.googleOAuthConfigured,
      offlineOrManualFallback: 'Import .eml files or paste email confirmation text into Communication Inbox.',
      ruleBasedPipeline: 'Keyword, sender domain, regex URL & deadline date parser.',
    },
    {
      provider: 'unstop',
      requiresPaidApiKey: false,
      oauthConfigured: false,
      offlineOrManualFallback: 'Capture Unstop links, authorized JSON/CSV exports, or Gmail Unstop alerts.',
      ruleBasedPipeline: 'Competition & round keyword classifier with SHA-256 deduplication.',
    },
    {
      provider: 'whatsapp',
      requiresPaidApiKey: false,
      oauthConfigured: cfg.whatsappBusinessConfigured,
      offlineOrManualFallback: 'Android NotificationListenerService (with OS permission), Share-to-App, or manual paste.',
      ruleBasedPipeline: 'Regex date, URL, and action extractor queued for approval.',
    },
    {
      provider: 'google_calendar',
      requiresPaidApiKey: false,
      oauthConfigured: cfg.googleOAuthConfigured,
      offlineOrManualFallback: 'Standard .ics iCalendar import and export via /api/calendar/ics.',
      ruleBasedPipeline: 'Scheduling conflict checks across deadlines and calendar events.',
    },
    {
      provider: 'github',
      requiresPaidApiKey: false,
      oauthConfigured: cfg.githubOAuthConfigured,
      offlineOrManualFallback: 'Manual GitHub repository URL linking and project milestone/update logs.',
      ruleBasedPipeline: 'HMAC-SHA256 verified webhook activity logging.',
    },
  ];
}
