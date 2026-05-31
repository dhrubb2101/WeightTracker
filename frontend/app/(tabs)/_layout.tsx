import { Tabs } from "expo-router";

import { theme } from "@/src/theme";
import { IconSplit, IconTrendUp, IconSparkle } from "@/src/icons";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          height: 78,
          paddingTop: 8,
          paddingBottom: 18,
        },
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "800",
          letterSpacing: 1.6,
        },
      }}
    >
      <Tabs.Screen
        name="split"
        options={{
          title: "SPLIT",
          tabBarIcon: ({ color }) => <IconSplit color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: "PROGRESS",
          tabBarIcon: ({ color }) => <IconTrendUp color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="summary"
        options={{
          title: "SUMMARY",
          tabBarIcon: ({ color }) => <IconSparkle color={color} size={22} />,
        }}
      />
    </Tabs>
  );
}
