import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { subscribeToAndroidNotifications } from '../src/services/androidWhatsAppBridge';

export default function RootLayout() {
  useEffect(() => {
    return subscribeToAndroidNotifications();
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="auth" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="share-capture" options={{ headerShown: true, title: 'Share to MyTrack AI' }} />
      </Stack>
    </>
  );
}
