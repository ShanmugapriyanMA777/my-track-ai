import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import type { Hackathon, Project } from '@mytrack/types';
import { THEME_TOKENS } from '@mytrack/ui';
import { apiRequest } from '../../src/services/apiClient';

const T = THEME_TOKENS.light;

export default function MobileProjectsScreen() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);

  useEffect(() => {
    apiRequest<{ projects: Project[] }>('/api/projects').then((r) => setProjects(r.projects)).catch(() => {});
    apiRequest<{ hackathons: Hackathon[] }>('/api/hackathons').then((r) => setHackathons(r.hackathons)).catch(() => {});
  }, []);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Text style={styles.heading}>Projects & Hackathons</Text>

      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>Projects ({projects.length})</Text>
        {projects.map((p) => (
          <View key={p.id} style={styles.item}>
            <Text style={styles.itemTitle}>{p.name}</Text>
            <Text style={styles.itemMeta}>{p.status} · {p.progress_percentage}%</Text>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>Hackathons ({hackathons.length})</Text>
        {hackathons.map((h) => (
          <View key={h.id} style={styles.item}>
            <Text style={styles.itemTitle}>{h.name}</Text>
            <Text style={styles.itemMeta}>{h.organizer} · {h.status}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.ground },
  heading: { fontSize: 22, fontWeight: '600', color: T.text },
  panel: { backgroundColor: T.surface, borderWidth: 1, borderColor: T.border, borderRadius: 10, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: T.text },
  item: { borderTopWidth: 1, borderTopColor: T.rule, paddingTop: 8 },
  itemTitle: { fontSize: 14, fontWeight: '500', color: T.text },
  itemMeta: { fontSize: 12, color: T.muted, marginTop: 2 },
});
