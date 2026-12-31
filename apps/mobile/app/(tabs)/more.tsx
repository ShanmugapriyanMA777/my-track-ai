import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { THEME_TOKENS } from '@mytrack/ui';
import { apiRequest, setMobileAuthToken } from '../../src/services/apiClient';
import {
  isAndroidNotificationAccessEnabled,
  openAndroidNotificationAccessSettings,
} from '../../src/services/androidWhatsAppBridge';

const T = THEME_TOKENS.light;

export default function MobileMoreScreen() {
  const router = useRouter();
  const [pendingCount, setPendingCount] = useState(0);
  const [listenerEnabled, setListenerEnabled] = useState(false);

  useEffect(() => {
    apiRequest<{ approvals: Array<{ status: string }> }>('/api/inbox')
      .then((d) => setPendingCount(d.approvals.filter((a) => a.status === 'pending').length))
      .catch(() => {});
    isAndroidNotificationAccessEnabled().then(setListenerEnabled).catch(() => {});
  }, []);

  async function enableAndroidListener() {
    const opened = await openAndroidNotificationAccessSettings();
    if (!opened) {
      Alert.alert(
        'Android Notification Access',
        'Available on Android devices under Settings -> Notification access to read Gmail & WhatsApp notification alerts with your explicit permission.'
      );
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={styles.heading}>More & Integrations</Text>

      <Pressable onPress={() => router.push('/share-capture')} style={styles.rowCard}>
        <Text style={styles.rowTitle}>Capture Gmail or WhatsApp Alert</Text>
        <Text style={styles.rowSub}>Share or paste email alerts & WhatsApp messages ({pendingCount} inbox items pending)</Text>
      </Pressable>

      <Pressable onPress={enableAndroidListener} style={styles.rowCard}>
        <Text style={styles.rowTitle}>
          Android Notification Access {listenerEnabled ? '· Enabled' : '· Not granted'}
        </Text>
        <Text style={styles.rowSub}>
          Allow Android NotificationListenerService to capture Gmail & WhatsApp notification alerts (never accesses encrypted databases)
        </Text>
      </Pressable>

      <Pressable
        onPress={() => {
          setMobileAuthToken(null);
          router.replace('/auth');
        }}
        style={[styles.rowCard, { borderColor: '#f5c2c7' }]}
      >
        <Text style={[styles.rowTitle, { color: T.negative }]}>Sign out</Text>
        <Text style={styles.rowSub}>Clear local mobile session token</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.ground },
  heading: { fontSize: 22, fontWeight: '600', color: T.text },
  rowCard: { backgroundColor: T.surface, borderWidth: 1, borderColor: T.border, borderRadius: 10, padding: 14, gap: 4 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: T.text },
  rowSub: { fontSize: 13, color: T.muted },
});
