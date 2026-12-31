import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import type { Task } from '@mytrack/types';
import { THEME_TOKENS } from '@mytrack/ui';
import { apiRequest } from '../../src/services/apiClient';

const T = THEME_TOKENS.light;

export default function MobilePlannerScreen() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState('');

  async function load() {
    const res = await apiRequest<{ tasks: Task[] }>('/api/tasks').catch(() => ({ tasks: [] }));
    setTasks(res.tasks);
  }

  useEffect(() => {
    load();
  }, []);

  async function addTask() {
    if (!title.trim()) return;
    await apiRequest('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({ title: title.trim(), priority: 'medium', category: 'Mobile' }),
    });
    setTitle('');
    await load();
  }

  async function toggle(t: Task) {
    await apiRequest(`/api/tasks/${t.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: t.status === 'completed' ? 'todo' : 'completed' }),
    });
    await load();
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={styles.heading}>Daily Planner</Text>
      <View style={styles.addRow}>
        <TextInput value={title} onChangeText={setTitle} placeholder="Add task..." style={styles.input} />
        <Pressable onPress={addTask} style={styles.addBtn}>
          <Text style={styles.addBtnText}>Add</Text>
        </Pressable>
      </View>

      {tasks.map((t) => (
        <Pressable key={t.id} onPress={() => toggle(t)} style={styles.taskCard}>
          <Text style={[styles.taskTitle, t.status === 'completed' && styles.done]}>{t.title}</Text>
          <Text style={styles.taskMeta}>{t.priority} · {t.category} · {t.status}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.ground },
  heading: { fontSize: 22, fontWeight: '600', color: T.text },
  addRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, height: 44, backgroundColor: T.surface, borderWidth: 1, borderColor: T.control, borderRadius: 8, paddingHorizontal: 12, color: T.text },
  addBtn: { height: 44, paddingHorizontal: 16, borderRadius: 8, backgroundColor: T.primary, alignItems: 'center', justifyContent: 'center' },
  addBtnText: { color: T.primaryInk, fontWeight: '600' },
  taskCard: { backgroundColor: T.surface, borderWidth: 1, borderColor: T.border, borderRadius: 8, padding: 12, gap: 4 },
  taskTitle: { fontSize: 15, fontWeight: '500', color: T.text },
  done: { textDecorationLine: 'line-through', color: T.muted },
  taskMeta: { fontSize: 12, color: T.muted },
});
