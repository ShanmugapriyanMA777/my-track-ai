import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, RefreshControl, StyleSheet } from 'react-native';
import type { AutomationApproval, ImportedMessage } from '@mytrack/types';
import { THEME_TOKENS } from '@mytrack/ui';
import { apiRequest } from '../../src/services/apiClient';

const T = THEME_TOKENS.light;

export default function MobileInboxScreen() {
  const [messages, setMessages] = useState<ImportedMessage[]>([]);
  const [approvals, setApprovals] = useState<AutomationApproval[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    setRefreshing(true);
    try {
      const res = await apiRequest<{ messages: ImportedMessage[]; approvals: AutomationApproval[] }>('/api/inbox');
      setMessages(res.messages || []);
      setApprovals(res.approvals || []);
    } catch {
      // handled when unauthenticated
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function decide(approvalId: string, decision: 'approve' | 'reject') {
    await apiRequest(`/api/inbox/approvals/${approvalId}`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await load();
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={styles.heading}>Communication Inbox</Text>
      {messages.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.sub}>No extracted messages yet. Share a WhatsApp message or import an email to review items here.</Text>
        </View>
      ) : (
        messages.map((m) => {
          const approval = approvals.find((a) => a.message_id === m.id);
          return (
            <View key={m.id} style={styles.card}>
              <Text style={styles.meta}>{m.provider.replace(/_/g, ' ')} · {m.category}</Text>
              <Text style={styles.title}>{m.subject}</Text>
              <Text style={styles.sub}>{m.extracted_summary || m.body_preview}</Text>
              {m.conflict_detected && (
                <Text style={styles.conflict}>{m.conflict_details?.message || 'Date conflict detected'}</Text>
              )}
              {approval && approval.status === 'pending' && (
                <View style={styles.actions}>
                  <Pressable onPress={() => decide(approval.id, 'approve')} style={styles.approveBtn}>
                    <Text style={styles.approveText}>Approve</Text>
                  </Pressable>
                  <Pressable onPress={() => decide(approval.id, 'reject')} style={styles.rejectBtn}>
                    <Text style={styles.rejectText}>Reject</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.ground },
  heading: { fontSize: 22, fontWeight: '600', color: T.text },
  card: { backgroundColor: T.surface, borderWidth: 1, borderColor: T.border, borderRadius: 10, padding: 14, gap: 6 },
  meta: { fontSize: 12, color: T.dataHue, fontWeight: '500' },
  title: { fontSize: 15, fontWeight: '600', color: T.text },
  sub: { fontSize: 13, color: T.muted },
  conflict: { fontSize: 12, color: T.warning, fontWeight: '500' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  approveBtn: { backgroundColor: T.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 6 },
  approveText: { color: T.primaryInk, fontSize: 13, fontWeight: '600' },
  rejectBtn: { borderWidth: 1, borderColor: T.control, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 6 },
  rejectText: { color: T.negative, fontSize: 13, fontWeight: '600' },
});
