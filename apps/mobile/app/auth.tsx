import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { THEME_TOKENS } from '@mytrack/ui';
import { apiRequest, setMobileAuthToken } from '../src/services/apiClient';
import { registerForPushNotificationsAsync } from '../src/services/notifications';

const T = THEME_TOKENS.light;

export default function MobileAuthScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    setLoading(true);
    try {
      if (mode === 'signup') {
        const res = await apiRequest<{ token?: string }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ full_name: fullName, email, password, timezone: 'Asia/Kolkata' }),
        });
        if (res.token) setMobileAuthToken(res.token);
      } else {
        const res = await apiRequest<{ token?: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        if (res.token) setMobileAuthToken(res.token);
      }
      await registerForPushNotificationsAsync().catch(() => {});
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert('Authentication failed', err instanceof Error ? err.message : 'Check credentials');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.brand}>MyTrack AI</Text>
        <Text style={styles.title}>{mode === 'login' ? 'Sign in' : 'Create account'}</Text>
        <Text style={styles.sub}>Your Life. Your Goals. One Intelligent Track.</Text>

        {mode === 'signup' && (
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Full name"
            style={styles.input}
            placeholderTextColor={T.faint}
          />
        )}
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Email address"
          autoCapitalize="none"
          keyboardType="email-address"
          style={styles.input}
          placeholderTextColor={T.faint}
        />
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secureTextEntry
          style={styles.input}
          placeholderTextColor={T.faint}
        />

        <Pressable onPress={submit} disabled={loading} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>{loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create workspace'}</Text>
        </Pressable>

        <Pressable onPress={() => setMode(mode === 'login' ? 'signup' : 'login')} style={styles.switchBtn}>
          <Text style={styles.switchText}>
            {mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.ground, justifyContent: 'center', padding: 20 },
  card: { backgroundColor: T.surface, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 20, gap: 12 },
  brand: { fontSize: 13, fontWeight: '600', color: T.dataHue },
  title: { fontSize: 24, fontWeight: '600', color: T.text },
  sub: { fontSize: 13, color: T.muted, marginBottom: 4 },
  input: { height: 44, borderWidth: 1, borderColor: T.control, borderRadius: 8, paddingHorizontal: 12, backgroundColor: T.surface, color: T.text },
  primaryBtn: { height: 44, borderRadius: 8, backgroundColor: T.primary, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryBtnText: { color: T.primaryInk, fontWeight: '600', fontSize: 15 },
  switchBtn: { paddingVertical: 8, alignItems: 'center' },
  switchText: { color: T.muted, fontSize: 13 },
});
