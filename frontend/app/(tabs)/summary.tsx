import { useState } from "react";
import {
  ActivityIndicator,
  ImageBackground,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { api } from "@/src/api";
import { theme, STATUS_LABEL, statusColor } from "@/src/theme";
import { mondayISO } from "@/src/hooks";
import type { WeeklySummary } from "@/src/types";

const SUMMARY_BG =
  "https://static.prod-images.emergentagent.com/jobs/8236cf38-0027-4f69-91b7-4af674a49846/images/ef92f5d6b5cee7cadf620d337ab4cb9d970f9daab2f2c8086d6dd791cae36d7b.png";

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

  const overallStatus = data?.overall_status;
  const overallColor = statusColor(overallStatus);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>AI POWERED</Text>
        <Text style={styles.title}>WEEKLY SUMMARY</Text>
        <Text style={styles.sub}>Week of {mondayISO()}</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        testID="summary-scroll"
      >
        {!data && !loading && (
          <View style={styles.emptyCard}>
            <Ionicons name="sparkles" size={32} color={theme.accent} />
            <Text style={styles.emptyTitle}>Get this week's progress report</Text>
            <Text style={styles.emptyBody}>
              Claude AI will compare every exercise to last week and grade your progress.
            </Text>
            <TouchableOpacity
              testID="gen-summary-btn"
              style={styles.primaryBtn}
              onPress={generate}
              activeOpacity={0.85}
            >
              <Ionicons name="sparkles" size={16} color="#fff" />
              <Text style={styles.primaryBtnText}>GENERATE SUMMARY</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading && (
          <View style={styles.emptyCard}>
            <ActivityIndicator color={theme.accent} size="large" />
            <Text style={styles.emptyTitle}>Crunching your numbers…</Text>
          </View>
        )}

        {error && (
          <View style={[styles.emptyCard, { borderColor: theme.red }]}>
            <Ionicons name="alert-circle" size={28} color={theme.red} />
            <Text style={[styles.emptyTitle, { color: theme.red }]}>{error}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={generate}>
              <Text style={styles.primaryBtnText}>RETRY</Text>
            </TouchableOpacity>
          </View>
        )}

        {data && (
          <>
            <ImageBackground
              source={{ uri: SUMMARY_BG }}
              style={styles.overallCard}
              imageStyle={{ opacity: 0.15, borderRadius: 10 }}
            >
              <View style={[styles.statusPill, { backgroundColor: overallColor.bg, borderColor: overallColor.fg }]}>
                <View style={[styles.statusDot, { backgroundColor: overallColor.fg }]} />
                <Text style={[styles.statusText, { color: overallColor.fg }]}>
                  {STATUS_LABEL[overallStatus || "slow_progress"]}
                </Text>
              </View>
              <Text style={styles.overallTitle}>THIS WEEK</Text>
              <Text style={styles.overallBody}>{data.overall_summary}</Text>
              <TouchableOpacity onPress={generate} style={styles.refreshBtn}>
                <Ionicons name="refresh" size={14} color={theme.textDim} />
                <Text style={styles.refreshText}>REGENERATE</Text>
              </TouchableOpacity>
            </ImageBackground>

            <Text style={styles.sectionTitle}>EXERCISE BREAKDOWN</Text>
            {data.exercises.length === 0 && (
              <Text style={styles.emptyBody}>No logged exercises yet.</Text>
            )}
            {data.exercises.map((ex, i) => {
              const c = statusColor(ex.status);
              return (
                <View key={`${ex.name}-${i}`} style={styles.exCard} testID={`summary-ex-${i}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.exName}>{ex.name}</Text>
                    {ex.note ? <Text style={styles.exNote}>{ex.note}</Text> : null}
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
                  </View>
                  <View style={[styles.exPill, { backgroundColor: c.bg, borderColor: c.fg }]}>
                    <Text style={[styles.exPillText, { color: c.fg }]}>
                      {STATUS_LABEL[ex.status] || ex.status}
                    </Text>
                  </View>
                </View>
              );
            })}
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

  overallCard: {
    borderRadius: 10,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 22,
    overflow: "hidden",
    gap: 10,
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
  overallTitle: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "900",
    letterSpacing: -0.5,
    marginTop: 4,
  },
  overallBody: { color: theme.textDim, fontSize: 14, lineHeight: 22 },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 10,
  },
  refreshText: { color: theme.textDim, fontSize: 10, letterSpacing: 2, fontWeight: "700" },

  sectionTitle: {
    color: theme.textDim,
    letterSpacing: 3,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 24,
    marginBottom: 10,
  },
  exCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 14,
    borderRadius: 8,
    marginBottom: 10,
    gap: 10,
  },
  exName: { color: "#fff", fontSize: 15, fontWeight: "700" },
  exNote: { color: theme.textDim, fontSize: 12, marginTop: 4, lineHeight: 18 },
  statRow: { flexDirection: "row", gap: 14, marginTop: 8 },
  statLabel: { color: theme.textMuted, fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  statVal: { color: "#fff", fontSize: 13, fontWeight: "800", letterSpacing: 0 },
  exPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  exPillText: { fontSize: 9, fontWeight: "800", letterSpacing: 1.5 },
});
