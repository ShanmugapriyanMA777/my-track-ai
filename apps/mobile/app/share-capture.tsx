import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { THEME_TOKENS } from '@mytrack/ui';
import { submitCapturedInboxContent } from '../src/services/androidWhatsAppBridge';

const T = THEME_TOKENS.light;

export default function ShareCaptureScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ text?: string; sender?: string; subject?: string; source?: string }>();
  const [sourceMode, setSourceMode] = useState<'gmail' | 'whatsapp_share'>(
    params.source === 'gmail' ? 'gmail' : 'whatsapp_share'
  );
  const [senderName, setSenderName] = useState(
    params.sender || (params.source === 'gmail' ? 'Gmail Notification' : 'Shared from WhatsApp')
  );
  const [subject, setSubject] = useState(params.subject || 'Shared message');
  const [bodyText, setBodyText] = useState(params.text || '');
  const [submitting, setSubmitting] = useState(false);

  function switchSource(next: 'gmail' | 'whatsapp_share') {
    setSourceMode(next);
    if (senderName === 'Shared from WhatsApp' || senderName === 'Gmail Notification') {
      setSenderName(next === 'gmail' ? 'Gmail Notification' : 'Shared from WhatsApp');
    }
  }

  async function saveToInbox() {
    if (!bodyText.trim()) {
      Alert.alert('Nothing to capture', 'Paste or share a message first.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitCapturedInboxContent({
        provider: sourceMode,
        senderName,
        senderHandle: sourceMode === 'gmail' ? 'com.google.android.gm' : 'whatsapp-share',
        subject,
        bodyText,
      });
      if (res.duplicate) {
        Alert.alert('Duplicate skipped', 'This message is already in your Communication Inbox.');
      } else {
        Alert.alert(
          res.conflictDetected ? 'Queued with date conflict warning' : 'Sent to Inbox for approval',
          res.message?.extracted_summary || 'Open Communication Inbox to approve or edit the suggested action.'
        );
      }
      router.back();
    } catch (err) {
      Alert.alert('Capture failed', err instanceof Error ? err.message : 'Unable to reach API');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={styles.heading}>Review shared content or alert</Text>
      <Text style={styles.desc}>
        MyTrack AI uses rule-based classification to turn shared Gmail or WhatsApp messages into suggested tasks or events. Nothing is saved to your schedule until you approve.
      </Text>

      <Text style={styles.label}>Notification / Share Source</Text>
      <View style={styles.toggleRow}>
        <Pressable
          onPress={() => switchSource('gmail')}
          style={[styles.toggleBtn, sourceMode === 'gmail' && styles.toggleBtnActive]}
        >
          <Text style={[styles.toggleText, sourceMode === 'gmail' && styles.toggleTextActive]}>Gmail Alert</Text>
        </Pressable>
        <Pressable
          onPress={() => switchSource('whatsapp_share')}
          style={[styles.toggleBtn, sourceMode === 'whatsapp_share' && styles.toggleBtnActive]}
        >
          <Text style={[styles.toggleText, sourceMode === 'whatsapp_share' && styles.toggleTextActive]}>WhatsApp</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>Source / Sender</Text>
      <TextInput value={senderName} onChangeText={setSenderName} style={styles.input} />

      <Text style={styles.label}>Title / Subject</Text>
      <TextInput value={subject} onChangeText={setSubject} style={styles.input} />

      <Text style={styles.label}>Message text or link</Text>
      <TextInput
        value={bodyText}
        onChangeText={setBodyText}
        multiline
        numberOfLines={6}
        style={[styles.input, { height: 140, textAlignVertical: 'top', paddingTop: 10 }]}
        placeholder="Paste Gmail notification or WhatsApp message..."
      />

      <Pressable onPress={saveToInbox} disabled={submitting} style={styles.btn}>
        <Text style={styles.btnText}>{submitting ? 'Classifying...' : 'Classify & queue in Inbox'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.ground },
  heading: { fontSize: 20, fontWeight: '600', color: T.text },
  desc: { fontSize: 13, color: T.muted },
  label: { fontSize: 12, fontWeight: '600', color: T.muted, marginTop: 4 },
  toggleRow: { flexDirection: 'row', gap: 8 },
  toggleBtn: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: T.control,
    backgroundColor: T.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtnActive: { backgroundColor: T.primary, borderColor: T.primary },
  toggleText: { fontSize: 13, fontWeight: '600', color: T.text },
  toggleTextActive: { color: T.primaryInk },
  input: { backgroundColor: T.surface, borderWidth: 1, borderColor: T.control, borderRadius: 8, paddingHorizontal: 12, height: 44, color: T.text },
  btn: { height: 46, borderRadius: 8, backgroundColor: T.primary, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  btnText: { color: T.primaryInk, fontWeight: '600', fontSize: 15 },
});
