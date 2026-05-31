import { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { theme, STATUS_LABEL, DAY_LABELS, statusColor } from "@/src/theme";
import { mondayISO } from "@/src/hooks";
import type { WeeklySummary } from "@/src/types";
import { IconSparkle } from "@/src/icons";

export default function Summary() {
  const [data, setData] = useState<WeeklySummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.post("/summary/weekly", { week_start: mondayISO() });
      setData(res);
    } catch (e: any) {
      setError(e?.message || "Failed to generate summary");
    } finally {
      setLoading(false);
    }
  };

  const overallColor = statusColor(data?.overall_status);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>AI POWERED · CLAUDE 4.5</Text>
        <Text style={styles.title}>WEEKLY SUMMARY</Text>
        <Text style={styles.sub}>Week of {mondayISO()}</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        testID="summary-scroll"
      >
        {!data && !loading && (
          <View style={styles.emptyCard}>
            <IconSparkle color={theme.accent} size={32} />
            <Text style={styles.emptyTitle}>Get this week's progress report</Text>
            <Text style={styles.emptyBody}>
              Claude AI will walk through your split day-by-day and grade every exercise
              against last week — with recommendations.
            </Text>
            <TouchableOpacity
              testID="gen-summary-btn"
              style={styles.primaryBtn}
              onPress={generate}
              activeOpacity={0.85}
            >
              <IconSparkle color="#fff" size={16} />
              <Text style={styles.primaryBtnText}>GENERATE SUMMARY</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading && (
          <View style={styles.emptyCard}>
            <ActivityIndicator color={theme.accent} size="large" />
            <Text style={styles.emptyTitle}>Crunching your numbers…</Text>
            <Text style={styles.emptyBody}>Going day-by-day across your split.</Text>
          </View>
        )}

        {error && (
          <View style={[styles.emptyCard, { borderColor: theme.red }]}>
            <Text style={[styles.emptyTitle, { color: theme.red }]}>Error</Text>
            <Text style={styles.emptyBody}>{error}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={generate}>
              <Text style={styles.primaryBtnText}>RETRY</Text>
            </TouchableOpacity>
          </View>
        )}

        {data && (
          <>
            {/* Muscle groups card */}
            <View style={styles.musclesCard}>
              <Text style={styles.sectionEyebrow}>FOCUS</Text>
              <Text style={styles.musclesTitle}>MUSCLES THIS SPLIT HITS</Text>
              {!!data.muscle_groups?.length && (
                <View style={styles.muscleChipRow}>
                  {data.muscle_groups.map((m) => (
                    <View key={m} style={styles.muscleChip}>
                      <Text style={styles.muscleChipText}>{m.toUpperCase()}</Text>
                    </View>
                  ))}
                </View>
              )}
              {data.muscle_groups_summary ? (
                <Text style={styles.musclesBody}>{data.muscle_groups_summary}</Text>
              ) : null}
            </View>

            {/* Overall verdict */}
            <View style={styles.overallCard}>
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: overallColor.bg, borderColor: overallColor.fg },
                ]}
              >
                <View style={[styles.statusDot, { backgroundColor: overallColor.fg }]} />
                <Text style={[styles.statusText, { color: overallColor.fg }]}>
                  {STATUS_LABEL[data.overall_status || "slow_progress"]}
                </Text>
              </View>
              <Text style={styles.overallTitle}>THIS WEEK</Text>
              <Text style={styles.overallBody}>{data.overall_summary}</Text>
              <TouchableOpacity onPress={generate} style={styles.refreshBtn} testID="summary-refresh">
                <Text style={styles.refreshText}>↻ REGENERATE</Text>
              </TouchableOpacity>
            </View>

            {/* Day-by-day */}
            <Text style={styles.sectionTitle}>DAY-BY-DAY BREAKDOWN</Text>

            {(!data.days || data.days.length === 0) && (
              <Text style={styles.emptyBody}>No training days analyzed yet.</Text>
            )}

            {data.days?.map((d, di) => (
              <View key={`${d.day_index}-${di}`} style={styles.dayCard} testID={`summary-day-${d.day_index}`}>
                <View style={styles.dayHead}>
                  <Text style={styles.dayLabel}>{DAY_LABELS[d.day_index]}</Text>
                  <Text style={styles.dayTitle}>{d.day_title}</Text>
                  {!!d.muscles_focused?.length && (
                    <Text style={styles.dayMuscles}>
                      {d.muscles_focused.join(" · ").toUpperCase()}
                    </Text>
                  )}
                </View>

                {d.exercises.map((ex, i) => {
                  const c = statusColor(ex.status);
                  return (
                    <View key={`${ex.name}-${i}`} style={styles.exCard}>
                      <View style={styles.exTop}>
                        <Text style={styles.exName}>{ex.name}</Text>
                        <View style={[styles.exPill, { backgroundColor: c.bg, borderColor: c.fg }]}>
                          <Text style={[styles.exPillText, { color: c.fg }]}>
                            {STATUS_LABEL[ex.status] || ex.status?.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.statRow}>
                        {ex.last_week !== undefined && (
                          <Text style={styles.statLabel}>
                            LAST <Text style={styles.statVal}>{ex.last_week}kg</Text>
                          </Text>
                        )}
                        {ex.this_week !== undefined && (
                          <Text style={styles.statLabel}>
                            THIS <Text style={[styles.statVal, { color: c.fg }]}>{ex.this_week}kg</Text>
                          </Text>
                        )}
                      </View>
                      {ex.note ? <Text style={styles.exNote}>{ex.note}</Text> : null}
                      {ex.recommendation ? (
                        <View style={styles.recBox}>
                          <Text style={styles.recLabel}>RECOMMENDED NEXT</Text>
                          <Text style={styles.recBody}>{ex.recommendation}</Text>
                        </View>
                      ) : null}
                    </View>
                  );
                })}

                {d.day_conclusion ? (
                  <View style={styles.dayConclusion}>
                    <Text style={styles.dayConclusionLabel}>COACH'S TAKE</Text>
                    <Text style={styles.dayConclusionBody}>{d.day_conclusion}</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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

  emptyCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: 28,
    alignItems: "center",
    gap: 14,
  },
  emptyTitle: { color: "#fff", fontSize: 16, fontWeight: "700", textAlign: "center" },
  emptyBody: { color: theme.textDim, fontSize: 13, textAlign: "center", lineHeight: 20 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.accent,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 6,
    marginTop: 4,
  },
  primaryBtnText: { color: "#fff", letterSpacing: 2, fontWeight: "800", fontSize: 13 },

  // Muscles
  musclesCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: 18,
    marginBottom: 12,
  },
  sectionEyebrow: { color: theme.accent, letterSpacing: 3, fontSize: 10, fontWeight: "800" },
  musclesTitle: { color: "#fff", fontSize: 17, fontWeight: "900", marginTop: 4 },
  muscleChipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  muscleChip: {
    backgroundColor: "rgba(0,122,255,0.12)",
    borderWidth: 1,
    borderColor: theme.accent,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
  },
  muscleChipText: { color: theme.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  musclesBody: { color: theme.textDim, fontSize: 13, lineHeight: 19, marginTop: 12 },

  // Overall
  overallCard: {
    borderRadius: 10,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 20,
    gap: 10,
    marginBottom: 14,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  overallTitle: { color: "#fff", fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
  overallBody: { color: theme.textDim, fontSize: 14, lineHeight: 22 },
  refreshBtn: { alignSelf: "flex-start", marginTop: 6 },
  refreshText: { color: theme.textDim, fontSize: 10, letterSpacing: 2, fontWeight: "800" },

  // Day card
  sectionTitle: {
    color: theme.textDim,
    letterSpacing: 3,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 14,
    marginBottom: 10,
  },
  dayCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: 16,
    marginBottom: 14,
  },
  dayHead: { marginBottom: 12 },
  dayLabel: { color: theme.accent, letterSpacing: 3, fontSize: 10, fontWeight: "800" },
  dayTitle: { color: "#fff", fontSize: 17, fontWeight: "900", marginTop: 3 },
  dayMuscles: { color: theme.textMuted, fontSize: 10, marginTop: 6, letterSpacing: 1.5, fontWeight: "700" },

  exCard: {
    backgroundColor: theme.card2,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  exTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  exName: { color: "#fff", fontSize: 14, fontWeight: "700", flex: 1 },
  exPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 3, borderWidth: 1 },
  exPillText: { fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  statRow: { flexDirection: "row", gap: 14, marginTop: 8 },
  statLabel: { color: theme.textMuted, fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  statVal: { color: "#fff", fontSize: 13, fontWeight: "800", letterSpacing: 0 },
  exNote: { color: theme.textDim, fontSize: 12, marginTop: 8, lineHeight: 18 },

  recBox: {
    marginTop: 10,
    padding: 10,
    backgroundColor: "rgba(0,122,255,0.08)",
    borderLeftWidth: 3,
    borderLeftColor: theme.accent,
    borderRadius: 4,
  },
  recLabel: { color: theme.accent, fontSize: 9, fontWeight: "800", letterSpacing: 1.8 },
  recBody: { color: "#fff", fontSize: 13, marginTop: 4, lineHeight: 19 },

  dayConclusion: {
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  dayConclusionLabel: { color: theme.textMuted, fontSize: 9, fontWeight: "800", letterSpacing: 2 },
  dayConclusionBody: { color: "#fff", fontSize: 13, marginTop: 4, lineHeight: 19 },
});
