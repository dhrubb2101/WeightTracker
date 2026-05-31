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
import type { Exercise, WorkoutLog } from "@/src/types";

type Row = {
  exercise: Exercise;
  weights: (number | null)[]; // length 7, Mon..Sun
  diff: number; // this week best vs last week best
};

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
        <Text style={styles.sub}>Top set per exercise · Mon → Sun</Text>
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
          const rows: Row[] = day.exercises.map((ex) => {
            const weights: (number | null)[] = Array(7).fill(null);
            thisLogs
              .filter((l) => l.exercise_id === ex.id)
              .forEach((l) => {
                weights[l.day_of_week] = l.top_weight;
              });
            const thisBest = Math.max(...weights.filter((w): w is number => w !== null), 0);
            const lastBest = Math.max(
              ...lastLogs.filter((l) => l.exercise_id === ex.id).map((l) => l.top_weight),
              0
            );
            return { exercise: ex, weights, diff: thisBest - lastBest };
          });

          return (
            <View key={day.id} style={styles.dayBlock}>
              <View style={styles.dayHead}>
                <Text style={styles.dayLabel}>{DAY_LABELS[day.day_index]}</Text>
                <Text style={styles.dayTitle}>{day.title}</Text>
              </View>

              <View style={styles.gridHeaderRow}>
                <View style={{ flex: 1 }} />
                {DAY_LABELS.map((d, i) => (
                  <Text
                    key={d}
                    style={[
                      styles.gridHead,
                      i === todayIdx && { color: theme.accent },
                    ]}
                  >
                    {d[0]}
                  </Text>
                ))}
              </View>

              {rows.length === 0 && (
                <Text style={styles.emptyText}>No exercises in this day.</Text>
              )}

              {rows.map((row) => (
                <View key={row.exercise.id} style={styles.row} testID={`progress-row-${row.exercise.id}`}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.exName} numberOfLines={1}>
                      {row.exercise.name}
                    </Text>
                    <Text
                      style={[
                        styles.diff,
                        {
                          color:
                            row.diff > 0
                              ? theme.green
                              : row.diff < 0
                              ? theme.red
                              : theme.yellow,
                        },
                      ]}
                    >
                      {row.diff > 0 ? `▲ +${row.diff}kg` : row.diff < 0 ? `▼ ${row.diff}kg` : "● same"}
                    </Text>
                  </View>
                  {row.weights.map((w, i) => {
                    const active = w !== null;
                    return (
                      <View
                        key={i}
                        style={[
                          styles.cell,
                          active && styles.cellActive,
                          i === todayIdx && active && { borderColor: theme.accent },
                        ]}
                      >
                        <Text
                          style={[
                            styles.cellText,
                            active && { color: "#fff", fontWeight: "800" },
                          ]}
                        >
                          {active ? String(w) : ""}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ))}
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

const CELL = 36;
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

  dayBlock: {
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
  dayTitle: { color: "#fff", fontSize: 14, fontWeight: "800", marginTop: 2 },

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
  exName: { color: "#fff", fontSize: 13, fontWeight: "600" },
  diff: { fontSize: 10, marginTop: 2, fontWeight: "700", letterSpacing: 0.5 },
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
    backgroundColor: "rgba(0,122,255,0.18)",
    borderColor: theme.accent,
  },
  cellText: { color: theme.textMuted, fontSize: 11 },
});
