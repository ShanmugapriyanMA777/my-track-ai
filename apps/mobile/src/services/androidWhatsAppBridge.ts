import { DeviceEventEmitter, Linking, NativeModules, Platform } from 'react-native';
import { apiRequest } from './apiClient';

export interface AndroidNotificationCapture {
  packageName: string;
  senderName: string;
  title: string;
  text: string;
  postedAtIso: string;
}

export const SUPPORTED_ANDROID_NOTIFICATION_PACKAGES = {
  'com.google.android.gm': 'gmail',
  'com.whatsapp': 'whatsapp_notification',
  'com.whatsapp.w4b': 'whatsapp_notification',
} as const;

type NativeBridgeShape = {
  drainPendingNotifications?: () => Promise<AndroidNotificationCapture[]>;
  isNotificationAccessEnabled?: () => Promise<boolean>;
};

function getNativeBridge(): NativeBridgeShape | null {
  if (Platform.OS !== 'android') return null;
  return (NativeModules.MyTrackNotificationBridge as NativeBridgeShape | undefined) || null;
}

/**
 * Opens Android system Notification Access settings so the user can explicitly grant or revoke
 * permission for MyTrack AI's NotificationListenerService (Gmail & WhatsApp alerts).
 */
export async function openAndroidNotificationAccessSettings(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    await Linking.sendIntent('android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS');
    return true;
  } catch {
    return false;
  }
}

export async function isAndroidNotificationAccessEnabled(): Promise<boolean> {
  const bridge = getNativeBridge();
  if (!bridge?.isNotificationAccessEnabled) return false;
  try {
    return Boolean(await bridge.isNotificationAccessEnabled());
  } catch {
    return false;
  }
}

export async function submitCapturedInboxContent(params: {
  provider: 'gmail' | 'whatsapp_notification' | 'whatsapp_share';
  senderName: string;
  senderHandle?: string | null;
  externalId?: string;
  subject: string;
  bodyText: string;
  receivedAt?: string;
  sourceUrl?: string | null;
}) {
  return apiRequest<{ duplicate: boolean; conflictDetected: boolean; message?: { id: string; extracted_summary: string } }>(
    '/api/inbox',
    {
      method: 'POST',
      body: JSON.stringify({
        provider: params.provider,
        external_id: params.externalId,
        sender_name: params.senderName,
        sender_handle: params.senderHandle ?? null,
        subject: params.subject,
        body_text: params.bodyText,
        received_at: params.receivedAt,
        source_url: params.sourceUrl || null,
      }),
    }
  );
}

/**
 * Preserved wrapper for WhatsApp notification/share submissions.
 */
export async function submitWhatsAppContentForReview(params: {
  mode: 'whatsapp_notification' | 'whatsapp_share';
  senderName: string;
  subject: string;
  bodyText: string;
  sourceUrl?: string | null;
}) {
  return submitCapturedInboxContent({
    provider: params.mode,
    senderName: params.senderName,
    subject: params.subject,
    bodyText: params.bodyText,
    sourceUrl: params.sourceUrl,
  });
}

export async function submitAndroidNotificationCapture(capture: AndroidNotificationCapture) {
  const provider =
    SUPPORTED_ANDROID_NOTIFICATION_PACKAGES[
      capture.packageName as keyof typeof SUPPORTED_ANDROID_NOTIFICATION_PACKAGES
    ];
  if (!provider) return null;

  const subject = capture.title.trim() || (provider === 'gmail' ? 'Gmail Notification' : 'WhatsApp Notification');
  const bodyText = capture.text.trim() || subject;
  return submitCapturedInboxContent({
    provider,
    senderName: capture.senderName.trim() || (provider === 'gmail' ? 'Gmail' : 'WhatsApp'),
    senderHandle: capture.packageName,
    subject,
    bodyText,
    receivedAt: capture.postedAtIso || new Date().toISOString(),
  });
}

/**
 * Drains queued Android notifications (Gmail + WhatsApp) and subscribes to live events while active.
 */
export function subscribeToAndroidNotifications(onProcessed?: (capture: AndroidNotificationCapture) => void): () => void {
  if (Platform.OS !== 'android') return () => {};

  const processCapture = async (capture: AndroidNotificationCapture) => {
    try {
      const res = await submitAndroidNotificationCapture(capture);
      if (res && onProcessed) onProcessed(capture);
    } catch {
      // Unauthenticated or offline — silently skipped until next active session
    }
  };

  const bridge = getNativeBridge();
  if (bridge?.drainPendingNotifications) {
    bridge
      .drainPendingNotifications()
      .then((items) => {
        for (const item of items || []) {
          void processCapture(item);
        }
      })
      .catch(() => {});
  }

  const subscription = DeviceEventEmitter.addListener('MyTrackAndroidNotification', (payload: AndroidNotificationCapture) => {
    void processCapture(payload);
  });

  return () => subscription.remove();
}
