import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { theme, DAY_LABELS } from "@/src/theme";
import { mondayISO, todayDayIndex, useActiveSplit } from "@/src/hooks";
import type { WorkoutLog } from "@/src/types";

export default function Progress() {
  const { split, loading } = useActiveSplit();
  const [thisLogs, setThisLogs] = useState<WorkoutLog[]>([]);
  const [lastLogs, setLastLogs] = useState<WorkoutLog[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const monday = mondayISO();

  const load = async () => {
    try {
      const tw = await api.get(`/logs/week?week_start=${monday}`);
      setThisLogs(tw.logs || []);
      const lwStart = isoMinusDays(monday, 7);
      const lw = await api.get(`/logs/week?week_start=${lwStart}`);
      setLastLogs(lw.logs || []);
    } catch {}
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

  if (!split) {
    return (
      <SafeAreaView style={styles.empty}>
        <Text style={styles.emptyText}>Create a split to track progress.</Text>
      </SafeAreaView>
    );
  }

  const todayIdx = todayDayIndex();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>WEEK OF {monday}</Text>
        <Text style={styles.title}>WEIGHT GRID</Text>
        <Text style={styles.sub}>Top set kg per exercise · Mon → Sun</Text>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={theme.accent}
          />
        }
        testID="progress-scroll"
      >
        {split.days.map((day) => {
          // Native day-of-week of the split day. Same index used everywhere.
          const splitDayIdx = day.day_index;
          // Build rows for each exercise
          const rows = day.exercises.map((ex) => {
            const weights: (number | null)[] = Array(7).fill(null);
            thisLogs
              .filter((l) => l.exercise_id === ex.id)
              .forEach((l) => {
                weights[l.day_of_week] = l.top_weight;
              });
            const thisVal = weights[splitDayIdx];
            const lastVal =
              lastLogs.find((l) => l.exercise_id === ex.id && l.day_of_week === splitDayIdx)
                ?.top_weight ?? null;
            return { ex, weights, thisVal, lastVal };
          });
          return (
            <View key={day.id} style={styles.dayCard}>
              <View style={styles.dayHead}>
                <Text style={styles.dayLabel}>{DAY_LABELS[splitDayIdx]}</Text>
                <Text style={styles.dayTitle}>{day.title}</Text>
              </View>

              {rows.length === 0 && (
                <Text style={styles.emptyText}>No exercises in this day.</Text>
              )}

              {/* Day header row: exercise label area | M T W T F S S */}
              {rows.length > 0 && (
                <View style={styles.gridHeaderRow}>
                  <View style={{ flex: 1 }} />
                  {DAY_LABELS.map((d, i) => (
                    <Text
                      key={d}
                      style={[
                        styles.gridHead,
                        i === todayIdx && { color: theme.accent },
                        i === splitDayIdx && { color: "#fff", fontWeight: "900" },
                      ]}
                    >
                      {d[0]}
                    </Text>
                  ))}
                </View>
              )}

              {rows.map(({ ex, weights, thisVal, lastVal }) => {
                const diff =
                  thisVal !== null && lastVal !== null ? thisVal - lastVal : null;
                const diffColor =
                  diff === null
                    ? theme.textMuted
                    : diff > 0
                      ? theme.green
                      : diff < 0
                        ? theme.red
                        : theme.yellow;
                return (
                  <View key={ex.id} style={styles.row} testID={`progress-row-${ex.id}`}>
                    <View style={{ flex: 1, paddingRight: 6 }}>
                      <Text style={styles.exName} numberOfLines={2}>
                        {ex.name}
                      </Text>
                      {diff !== null && (
                        <Text style={[styles.diff, { color: diffColor }]}>
                          {diff > 0 ? `▲ +${diff}kg` : diff < 0 ? `▼ ${diff}kg` : "● same"}
                        </Text>
                      )}
                    </View>
                    {weights.map((w, i) => {
                      const active = w !== null;
                      const isSplitDay = i === splitDayIdx;
                      return (
                        <View
                          key={i}
                          style={[
                            styles.cell,
                            active && styles.cellActive,
                            isSplitDay && !active && styles.cellSplitDay,
                            isSplitDay && active && { borderColor: theme.accent },
                          ]}
                        >
                          <Text
                            style={[
                              styles.cellText,
                              active && styles.cellTextActive,
                            ]}
                          >
                            {active ? String(w) : ""}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

function isoMinusDays(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

const CELL = 34;
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg },
  emptyText: { color: theme.textMuted, fontSize: 13, padding: 12 },
  header: { paddingHorizontal: 22, paddingTop: 6, paddingBottom: 14 },
  eyebrow: { color: theme.accent, letterSpacing: 3, fontSize: 10, fontWeight: "800" },
  title: {
    color: "#fff",
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: -0.5,
    textTransform: "uppercase",
    marginTop: 2,
  },
  sub: { color: theme.textDim, fontSize: 12, marginTop: 4 },

  dayCard: {
    marginHorizontal: 14,
    marginBottom: 14,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 12,
  },
  dayHead: { marginBottom: 10 },
  dayLabel: { color: theme.accent, fontSize: 10, letterSpacing: 3, fontWeight: "800" },
  dayTitle: { color: "#fff", fontSize: 16, fontWeight: "800", marginTop: 2 },

  gridHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderColor: theme.border,
    gap: 3,
  },
  gridHead: {
    width: CELL,
    textAlign: "center",
    color: theme.textMuted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    gap: 3,
  },
  exName: { color: "#fff", fontSize: 12, fontWeight: "600" },
  diff: { fontSize: 9, marginTop: 2, fontWeight: "700", letterSpacing: 0.5 },
  cell: {
    width: CELL,
    height: CELL,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: "rgba(255,255,255,0.03)",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
  },
  cellActive: {
    backgroundColor: "rgba(0,122,255,0.2)",
    borderColor: theme.accent,
  },
  cellSplitDay: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderColor: theme.borderStrong,
    borderStyle: "dashed",
  },
  cellText: { color: theme.textMuted, fontSize: 11 },
  cellTextActive: { color: "#fff", fontWeight: "800" },
});
