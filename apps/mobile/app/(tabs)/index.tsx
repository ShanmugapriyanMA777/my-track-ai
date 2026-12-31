import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import type { DashboardSnapshot } from '@mytrack/types';
import { THEME_TOKENS } from '@mytrack/ui';
import { apiRequest } from '../../src/services/apiClient';

const T = THEME_TOKENS.light;

export default function MobileHomeScreen() {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    setRefreshing(true);
    try {
      const data = await apiRequest<DashboardSnapshot>('/api/dashboard');
      setSnapshot(data);
    } catch {
      router.replace('/auth');
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Overview</Text>
        <Text style={styles.sub}>{snapshot?.profile?.timezone || 'Asia/Kolkata'}</Text>
      </View>

      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Productivity</Text>
          <Text style={styles.kpiVal}>{snapshot?.productivityScore ?? 0}/100</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Open tasks</Text>
          <Text style={styles.kpiVal}>{snapshot?.tasksPending ?? 0}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Hackathons</Text>
          <Text style={styles.kpiVal}>{snapshot?.activeHackathons.length ?? 0}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Inbox pending</Text>
          <Text style={[styles.kpiVal, { color: T.dataHue }]}>{snapshot?.pendingApprovalsCount ?? 0}</Text>
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Upcoming deadlines</Text>
        {!snapshot || snapshot.upcomingDeadlines.length === 0 ? (
          <Text style={styles.empty}>No deadlines scheduled yet.</Text>
        ) : (
          snapshot.upcomingDeadlines.slice(0, 5).map((d) => (
            <View key={`${d.source_module}-${d.id}`} style={styles.row}>
              <Text style={styles.rowTitle}>{d.title}</Text>
              <Text style={styles.rowMeta}>{d.source_module} · {d.due_at.slice(0, 10)}</Text>
            </View>
          ))
        )}
      </View>

      <Pressable onPress={() => router.push('/share-capture')} style={styles.actionBtn}>
        <Text style={styles.actionBtnText}>Capture / Share WhatsApp Message</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.ground },
  header: { gap: 2 },
  title: { fontSize: 24, fontWeight: '600', color: T.text },
  sub: { fontSize: 13, color: T.muted },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { width: '48%', backgroundColor: T.surface, borderRadius: 10, borderWidth: 1, borderColor: T.border, padding: 14 },
  kpiLabel: { fontSize: 12, color: T.muted },
  kpiVal: { fontSize: 22, fontWeight: '600', color: T.text, marginTop: 4 },
  panel: { backgroundColor: T.surface, borderRadius: 10, borderWidth: 1, borderColor: T.border, padding: 16, gap: 10 },
  panelTitle: { fontSize: 16, fontWeight: '600', color: T.text },
  empty: { fontSize: 13, color: T.muted },
  row: { borderTopWidth: 1, borderTopColor: T.rule, paddingTop: 8 },
  rowTitle: { fontSize: 14, fontWeight: '500', color: T.text },
  rowMeta: { fontSize: 12, color: T.muted, marginTop: 2 },
  actionBtn: { height: 46, borderRadius: 8, backgroundColor: T.primary, alignItems: 'center', justifyContent: 'center' },
  actionBtnText: { color: T.primaryInk, fontWeight: '600' },
});
