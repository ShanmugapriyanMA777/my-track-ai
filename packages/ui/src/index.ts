export const THEME_TOKENS = {
  light: {
    ground: '#f8f8f8',
    surface: '#ffffff',
    raised: '#eeeeee',
    active: '#ebebeb',
    border: '#e6e6e6',
    rule: '#f0f0f0',
    control: '#d4d4d4',
    text: '#0a0a0a',
    muted: '#5f6368',
    faint: '#6b6b6b',
    primary: '#141414',
    primaryInk: '#ffffff',
    dataHue: '#1d5fbf',
    positive: '#247b50',
    negative: '#c4242a',
    warning: '#92400e',
    pillPositiveBg: '#dcfae5',
    pillPositiveInk: '#04250e',
    pillNegativeBg: '#ffedea',
    pillNegativeInk: '#831c1e',
    pillWarningBg: '#fffbeb',
    pillWarningInk: '#92400e',
    pillNeutralBg: '#eeeeee',
    pillNeutralInk: '#3d3d3d',
  },
} as const;

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
] as const;

export const HACKATHON_STATUS_LABELS: Record<string, string> = {
  interested: 'Interested',
  registration_pending: 'Registration Pending',
  registered: 'Registered',
  team_formation: 'Team Formation',
  idea_development: 'Idea Development',
  development: 'Development',
  submission_pending: 'Submission Pending',
  submitted: 'Submitted',
  shortlisted: 'Shortlisted',
  finalist: 'Finalist',
  winner: 'Winner',
  completed: 'Completed',
  rejected: 'Rejected',
};

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  idea: 'Idea',
  planning: 'Planning',
  development: 'Development',
  testing: 'Testing',
  completed: 'Completed',
  on_hold: 'On Hold',
  archived: 'Archived',
};

export const CONNECTION_STATUS_LABELS: Record<string, string> = {
  not_connected: 'Not Connected',
  connecting: 'Connecting',
  connected: 'Connected',
  syncing: 'Syncing',
  failed: 'Failed',
  permission_expired: 'Permission Expired',
  disconnected: 'Disconnected',
};

export function formatCurrency(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
