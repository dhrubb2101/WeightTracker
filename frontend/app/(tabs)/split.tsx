import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { api } from "@/src/api";
import { theme, DAY_LABELS } from "@/src/theme";
import { todayDayIndex, todayISO, useActiveSplit } from "@/src/hooks";
import type { Exercise, Split, SplitDay, WorkoutLog } from "@/src/types";

type LogMap = Record<string, WorkoutLog>; // exercise_id -> log for today

export default function SplitScreen() {
  const [refresh, setRefresh] = useState(0);
  const { split, loading, reload } = useActiveSplit(refresh);
  const [todayLogs, setTodayLogs] = useState<LogMap>({});
  const [logModal, setLogModal] = useState<{ ex: Exercise; existing?: WorkoutLog } | null>(null);
  const [searchOpen, setSearchOpen] = useState<{ day: SplitDay } | null>(null);
  const [editing, setEditing] = useState<{ day: SplitDay; ex: Exercise } | null>(null);

  const todayIdx = todayDayIndex();
  const dateStr = todayISO();

  const loadTodayLogs = async () => {
    try {
      const { logs } = await api.get(`/logs/week?week_start=${weekStartFor(dateStr)}`);
      const m: LogMap = {};
      (logs as WorkoutLog[]).forEach((l) => {
        if (l.date === dateStr) m[l.exercise_id] = l;
      });
      setTodayLogs(m);
    } catch {}
  };

  useEffect(() => {
    if (split) loadTodayLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [split?.id, refresh]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

  if (!split) {
    return (
      <SafeAreaView style={styles.empty} edges={["top"]}>
        <Text style={styles.emptyText}>No active split. Go back and create one.</Text>
      </SafeAreaView>
    );
  }

  const updateSplit = async (newDays: SplitDay[]) => {
    try {
      const updated = await api.put(`/split/${split.id}`, { days: newDays });
      setRefresh((r) => r + 1);
      return updated;
    } catch (e: any) {
      Alert.alert("Update failed", e?.message || "");
    }
  };

  const handleDeleteExercise = (day: SplitDay, exId: string) => {
    const newDays = split.days.map((d) =>
      d.id === day.id ? { ...d, exercises: d.exercises.filter((e) => e.id !== exId) } : d
    );
    updateSplit(newDays);
  };

  const handleSaveExercise = (day: SplitDay, ex: Exercise, isNew: boolean) => {
    const newDays = split.days.map((d) => {
      if (d.id !== day.id) return d;
      if (isNew) return { ...d, exercises: [...d.exercises, ex] };
      return { ...d, exercises: d.exercises.map((e) => (e.id === ex.id ? ex : e)) };
    });
    updateSplit(newDays);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <Header
        title={split.name?.toUpperCase() || "MY SPLIT"}
        subtitle={`${DAY_LABELS[todayIdx]} · ${dateStr}`}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        testID="split-scroll"
      >
        {split.days.map((day) => (
          <DayCard
            key={day.id}
            day={day}
            isToday={day.day_index === todayIdx}
            todayLogs={todayLogs}
            onAdd={() => setSearchOpen({ day })}
            onEdit={(ex) => setEditing({ day, ex })}
            onDelete={(exId) =>
              Alert.alert("Delete exercise?", "This removes it from your split.", [
                { text: "Cancel", style: "cancel" },
                { text: "Delete", style: "destructive", onPress: () => handleDeleteExercise(day, exId) },
              ])
            }
            onLog={(ex) => setLogModal({ ex, existing: todayLogs[ex.id] })}
          />
        ))}
      </ScrollView>

      {searchOpen && (
        <ExerciseSearchModal
          day={searchOpen.day}
          onClose={() => setSearchOpen(null)}
          onPick={(name) => {
            const ex: Exercise = {
              id: cryptoId(),
              name,
              sets: 3,
              reps: "8-12",
            };
            handleSaveExercise(searchOpen.day, ex, true);
            setSearchOpen(null);
          }}
        />
      )}

      {editing && (
        <EditExerciseModal
          initial={editing.ex}
          onClose={() => setEditing(null)}
          onSave={(ex) => {
            handleSaveExercise(editing.day, ex, false);
            setEditing(null);
          }}
        />
      )}

      {logModal && (
        <LogWeightModal
          exercise={logModal.ex}
          existing={logModal.existing}
          date={dateStr}
          onClose={() => setLogModal(null)}
          onSaved={async () => {
            setLogModal(null);
            await loadTodayLogs();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }}
        />
      )}
    </SafeAreaView>
  );
}

function cryptoId() {
  // simple id generator (no crypto dep required)
  return "ex-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function weekStartFor(dateStr: string) {
  const d = new Date(dateStr + "T00:00:00");
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
}

// ---------- Header ----------

function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.headerWrap}>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerEyebrow}>WEEKLY SPLIT</Text>
        <Text style={styles.headerTitle}>{title}</Text>
        {subtitle ? <Text style={styles.headerSub}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

// ---------- Day Card ----------

function DayCard({
  day,
  isToday,
  todayLogs,
  onAdd,
  onEdit,
  onDelete,
  onLog,
}: {
  day: SplitDay;
  isToday: boolean;
  todayLogs: LogMap;
  onAdd: () => void;
  onEdit: (ex: Exercise) => void;
  onDelete: (id: string) => void;
  onLog: (ex: Exercise) => void;
}) {
  return (
    <View style={[styles.dayCard, isToday && styles.dayCardToday]} testID={`day-card-${day.day_index}`}>
      <View style={styles.dayHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.dayLabel}>{DAY_LABELS[day.day_index]}</Text>
          <Text style={styles.dayTitle}>{day.title}</Text>
        </View>
        <TouchableOpacity
          testID={`add-exercise-${day.day_index}`}
          onPress={onAdd}
          activeOpacity={0.85}
          style={styles.addBtn}
        >
          <Ionicons name="add" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {day.exercises.length === 0 && (
        <Text style={styles.emptyEx}>No exercises yet. Tap + to add.</Text>
      )}

      {day.exercises.map((ex) => {
        const log = todayLogs[ex.id];
        return (
          <View key={ex.id} style={styles.exRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.exName}>{ex.name}</Text>
              <Text style={styles.exMeta}>
                {ex.sets} sets · {ex.reps} reps
                {log ? `  ·  TODAY ${log.top_weight}kg` : ""}
              </Text>
            </View>
            <View style={styles.exActions}>
              {isToday && (
                <TouchableOpacity
                  testID={`log-${ex.id}`}
                  onPress={() => onLog(ex)}
                  activeOpacity={0.85}
                  style={[
                    styles.logBtn,
                    log && { backgroundColor: theme.greenBg, borderColor: theme.green },
                  ]}
                >
                  <Ionicons
                    name={log ? "checkmark" : "barbell-outline"}
                    size={14}
                    color={log ? theme.green : theme.accent}
                  />
                  <Text style={[styles.logBtnText, log && { color: theme.green }]}>
                    {log ? "LOGGED" : "LOG"}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                testID={`edit-${ex.id}`}
                onPress={() => onEdit(ex)}
                activeOpacity={0.7}
                style={styles.iconBtn}
              >
                <Ionicons name="create-outline" size={16} color={theme.textDim} />
              </TouchableOpacity>
              <TouchableOpacity
                testID={`delete-${ex.id}`}
                onPress={() => onDelete(ex.id)}
                activeOpacity={0.7}
                style={styles.iconBtn}
              >
                <Ionicons name="trash-outline" size={16} color={theme.textDim} />
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------- Search Modal ----------

function ExerciseSearchModal({
  day,
  onClose,
  onPick,
}: {
  day: SplitDay;
  onClose: () => void;
  onPick: (name: string) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<any>(null);

  useEffect(() => {
    if (!q.trim()) {
      setResults([]);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        setLoading(true);
        const res = await api.post("/exercise/search", { query: q });
        setResults(res.results || []);
      } catch (e) {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);
  }, [q]);

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetEyebrow}>ADD TO {DAY_LABELS[day.day_index]}</Text>
              <Text style={styles.sheetTitle}>SEARCH EXERCISE</Text>
            </View>
            <Pressable onPress={onClose} testID="search-close">
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
          </View>
          <View style={styles.searchBar}>
            <Ionicons name="sparkles" size={16} color={theme.accent} />
            <TextInput
              testID="search-input"
              autoFocus
              value={q}
              onChangeText={setQ}
              placeholder="e.g. lateral raise, hip thrust…"
              placeholderTextColor={theme.textMuted}
              style={styles.searchInput}
            />
            {loading && <ActivityIndicator color={theme.accent} size="small" />}
          </View>
          <FlatList
            data={results}
            keyExtractor={(item, i) => `${item}-${i}`}
            ListEmptyComponent={
              <Text style={styles.emptyResults}>
                {q.trim() ? (loading ? "" : "No matches.") : "Search powered by Claude AI."}
              </Text>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`search-result-${item}`}
                style={styles.resultRow}
                onPress={() => onPick(item)}
                activeOpacity={0.85}
              >
                <Ionicons name="add-circle-outline" size={20} color={theme.accent} />
                <Text style={styles.resultText}>{item}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      </View>
    </Modal>
  );
}

// ---------- Edit Exercise ----------

function EditExerciseModal({
  initial,
  onClose,
  onSave,
}: {
  initial: Exercise;
  onClose: () => void;
  onSave: (ex: Exercise) => void;
}) {
  const [name, setName] = useState(initial.name);
  const [sets, setSets] = useState(String(initial.sets));
  const [reps, setReps] = useState(initial.reps);

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetEyebrow}>EDIT EXERCISE</Text>
              <Text style={styles.sheetTitle} numberOfLines={1}>{initial.name.toUpperCase()}</Text>
            </View>
            <Pressable onPress={onClose} testID="edit-close">
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
          </View>
          <KeyboardAwareScrollView bottomOffset={20}>
            <Field label="NAME" value={name} onChange={setName} testID="edit-name" />
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Field label="SETS" value={sets} onChange={setSets} keyboardType="number-pad" testID="edit-sets" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="REPS" value={reps} onChange={setReps} testID="edit-reps" />
              </View>
            </View>
            <TouchableOpacity
              testID="edit-save"
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={() =>
                onSave({
                  ...initial,
                  name: name.trim() || initial.name,
                  sets: parseInt(sets) || initial.sets,
                  reps: reps.trim() || initial.reps,
                })
              }
            >
              <Text style={styles.primaryBtnText}>SAVE CHANGES</Text>
            </TouchableOpacity>
          </KeyboardAwareScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChange,
  keyboardType,
  testID,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboardType?: any;
  testID?: string;
}) {
  return (
    <View style={{ marginVertical: 8 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        keyboardType={keyboardType}
        style={styles.fieldInput}
        placeholderTextColor={theme.textMuted}
      />
    </View>
  );
}

// ---------- Log Weight ----------

function LogWeightModal({
  exercise,
  existing,
  date,
  onClose,
  onSaved,
}: {
  exercise: Exercise;
  existing?: WorkoutLog;
  date: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initialSets = useMemo(() => {
    if (existing?.sets?.length) return existing.sets.map((s) => ({ weight: String(s.weight), reps: String(s.reps) }));
    return Array.from({ length: exercise.sets || 3 }).map(() => ({ weight: "", reps: "" }));
  }, [existing, exercise.sets]);
  const [sets, setSets] = useState<{ weight: string; reps: string }[]>(initialSets);
  const [saving, setSaving] = useState(false);

  const updateSet = (i: number, key: "weight" | "reps", val: string) => {
    setSets((arr) => arr.map((s, idx) => (idx === i ? { ...s, [key]: val } : s)));
  };

  const addSet = () => setSets((arr) => [...arr, { weight: "", reps: "" }]);

  const save = async () => {
    const cleaned = sets
      .map((s) => ({ weight: parseFloat(s.weight) || 0, reps: parseInt(s.reps) || 0 }))
      .filter((s) => s.weight > 0 || s.reps > 0);
    if (!cleaned.length) {
      Alert.alert("Add some sets", "Enter at least one set with a weight.");
      return;
    }
    try {
      setSaving(true);
      await api.post("/logs", {
        exercise_id: exercise.id,
        exercise_name: exercise.name,
        date,
        sets: cleaned,
      });
      onSaved();
    } catch (e: any) {
      Alert.alert("Save failed", e?.message || "");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={[styles.sheet, { maxHeight: "92%" }]}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetEyebrow}>LOG TODAY · {date}</Text>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {exercise.name.toUpperCase()}
              </Text>
            </View>
            <Pressable onPress={onClose} testID="log-close">
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
          </View>

          <KeyboardAwareScrollView bottomOffset={20} contentContainerStyle={{ paddingBottom: 24 }}>
            <View style={styles.setHeaderRow}>
              <Text style={[styles.setHead, { width: 40 }]}>SET</Text>
              <Text style={[styles.setHead, { flex: 1 }]}>WEIGHT (KG)</Text>
              <Text style={[styles.setHead, { flex: 1 }]}>REPS</Text>
            </View>
            {sets.map((s, i) => (
              <View key={i} style={styles.setRow}>
                <Text style={styles.setIdx}>{i + 1}</Text>
                <TextInput
                  testID={`set-weight-${i}`}
                  value={s.weight}
                  onChangeText={(v) => updateSet(i, "weight", v)}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.setInput, { flex: 1 }]}
                />
                <TextInput
                  testID={`set-reps-${i}`}
                  value={s.reps}
                  onChangeText={(v) => updateSet(i, "reps", v)}
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.setInput, { flex: 1 }]}
                />
              </View>
            ))}
            <TouchableOpacity testID="add-set" onPress={addSet} activeOpacity={0.8} style={styles.addSetBtn}>
              <Ionicons name="add" size={16} color={theme.accent} />
              <Text style={styles.addSetText}>ADD SET</Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="log-save"
              style={[styles.primaryBtn, saving && { opacity: 0.6 }]}
              activeOpacity={0.85}
              disabled={saving}
              onPress={save}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>SAVE WORKOUT</Text>}
            </TouchableOpacity>
          </KeyboardAwareScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ---------- Styles ----------

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg },
  emptyText: { color: theme.textDim },

  headerWrap: {
    paddingHorizontal: 22,
    paddingTop: 6,
    paddingBottom: 16,
    flexDirection: "row",
    alignItems: "flex-end",
  },
  headerEyebrow: {
    color: theme.accent,
    letterSpacing: 3,
    fontSize: 10,
    fontWeight: "800",
  },
  headerTitle: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: -0.5,
    textTransform: "uppercase",
    marginTop: 2,
  },
  headerSub: { color: theme.textDim, fontSize: 12, marginTop: 4, letterSpacing: 2 },

  dayCard: {
    marginHorizontal: 18,
    marginBottom: 14,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 16,
  },
  dayCardToday: {
    borderColor: theme.accent,
    backgroundColor: "rgba(0,122,255,0.05)",
  },
  dayHead: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  dayLabel: { color: theme.accent, letterSpacing: 3, fontSize: 11, fontWeight: "800" },
  dayTitle: { color: "#fff", fontSize: 17, fontWeight: "800", marginTop: 2 },
  addBtn: {
    width: 36,
    height: 36,
    backgroundColor: theme.accent,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
  },
  emptyEx: { color: theme.textMuted, fontSize: 12, paddingVertical: 8 },

  exRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderColor: theme.border,
    gap: 8,
  },
  exName: { color: "#fff", fontSize: 15, fontWeight: "600" },
  exMeta: { color: theme.textDim, fontSize: 11, marginTop: 3, letterSpacing: 0.5 },
  exActions: { flexDirection: "row", gap: 6, alignItems: "center" },
  logBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: theme.accent,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: "rgba(0,122,255,0.08)",
  },
  logBtnText: { color: theme.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  iconBtn: { padding: 6 },

  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: theme.surface,
    borderTopWidth: 1,
    borderColor: theme.border,
    padding: 20,
    minHeight: "60%",
    maxHeight: "85%",
  },
  sheetHead: { flexDirection: "row", alignItems: "flex-start", marginBottom: 14 },
  sheetEyebrow: { color: theme.accent, letterSpacing: 3, fontSize: 10, fontWeight: "800" },
  sheetTitle: { color: "#fff", fontSize: 20, fontWeight: "900", letterSpacing: -0.3, marginTop: 4 },

  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 12 : 6,
    borderRadius: 6,
  },
  searchInput: { flex: 1, color: "#fff", fontSize: 15 },
  emptyResults: { color: theme.textMuted, fontSize: 13, paddingVertical: 16, textAlign: "center" },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: theme.border,
  },
  resultText: { color: "#fff", fontSize: 15 },

  fieldLabel: { color: theme.textDim, fontSize: 10, letterSpacing: 2, fontWeight: "800", marginBottom: 6 },
  fieldInput: {
    color: "#fff",
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 6,
    fontSize: 15,
  },
  primaryBtn: {
    backgroundColor: theme.accent,
    paddingVertical: 16,
    borderRadius: 6,
    alignItems: "center",
    marginTop: 18,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", letterSpacing: 2, fontSize: 13 },

  setHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  setHead: { color: theme.textDim, letterSpacing: 1.6, fontSize: 10, fontWeight: "800" },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginVertical: 5,
  },
  setIdx: {
    width: 40,
    color: theme.accent,
    fontSize: 16,
    fontWeight: "800",
  },
  setInput: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    color: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 6,
    fontSize: 16,
    textAlign: "center",
  },
  addSetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    marginTop: 6,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 6,
    borderStyle: "dashed",
  },
  addSetText: { color: theme.accent, fontSize: 11, letterSpacing: 2, fontWeight: "800" },
});
