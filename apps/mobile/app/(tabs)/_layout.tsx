import React from 'react';
import { Tabs } from 'expo-router';
import { Calendar, FolderKanban, Home, Inbox, Menu } from 'lucide-react-native';
import { THEME_TOKENS } from '@mytrack/ui';

const T = THEME_TOKENS.light;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: T.text,
        tabBarInactiveTintColor: T.muted,
        tabBarStyle: {
          backgroundColor: T.surface,
          borderTopColor: T.border,
          height: 60,
          paddingBottom: 6,
          paddingTop: 6,
        },
        headerStyle: { backgroundColor: T.surface },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '600', fontSize: 17, color: T.text },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="planner"
        options={{
          title: 'Planner',
          tabBarIcon: ({ color, size }) => <Calendar color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="projects"
        options={{
          title: 'Projects',
          tabBarIcon: ({ color, size }) => <FolderKanban color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: 'Inbox',
          tabBarIcon: ({ color, size }) => <Inbox color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => <Menu color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
