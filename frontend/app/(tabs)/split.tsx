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
import * as Haptics from "expo-haptics";
import * as DocumentPicker from "expo-document-picker";
import {
  useAudioRecorder,
  useAudioRecorderState,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  RecordingPresets,
} from "expo-audio";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { api } from "@/src/api";
import { theme, DAY_LABELS } from "@/src/theme";
import { todayDayIndex, todayISO, useActiveSplit } from "@/src/hooks";
import type { Exercise, Split, SplitDay, WorkoutLog } from "@/src/types";
import { IconMinusCircle, IconDocument, IconEdit, IconMic, IconSparkle, IconSwap } from "@/src/icons";

type LogMap = Record<string, WorkoutLog>;

export default function SplitScreen() {
  const [refresh, setRefresh] = useState(0);
  const { split, loading } = useActiveSplit(refresh);
  const [todayLogs, setTodayLogs] = useState<LogMap>({});
  const [staged, setStaged] = useState<Record<string, Record<string, string>>>({});
  const [savingDayId, setSavingDayId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState<{ day: SplitDay } | null>(null);
  const [editOpen, setEditOpen] = useState<{ day: SplitDay; ex: Exercise } | null>(null);
  const [reimportOpen, setReimportOpen] = useState(false);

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
      <SafeAreaView style={styles.empty}>
        <Text style={styles.emptyText}>No active split. Go back and create one.</Text>
      </SafeAreaView>
    );
  }

  const updateSplit = async (newDays: SplitDay[]) => {
    try {
      await api.put(`/split/${split.id}`, { days: newDays });
      setRefresh((r) => r + 1);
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

  const handleAddExercise = (day: SplitDay, name: string) => {
    const ex: Exercise = {
      id: "ex-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
      name,
      sets: 3,
      reps: "8-12",
    };
    const newDays = split.days.map((d) =>
      d.id === day.id ? { ...d, exercises: [...d.exercises, ex] } : d
    );
    updateSplit(newDays);
  };

  const handleEditExercise = (day: SplitDay, updated: Exercise) => {
    const newDays = split.days.map((d) =>
      d.id === day.id
        ? { ...d, exercises: d.exercises.map((e) => (e.id === updated.id ? updated : e)) }
        : d
    );
    updateSplit(newDays);
  };

  const setStagedWeight = (dayId: string, exId: string, v: string) =>
    setStaged((s) => ({ ...s, [dayId]: { ...(s[dayId] || {}), [exId]: v } }));

  const submitDay = async (day: SplitDay) => {
    const dayStaged = staged[day.id] || {};
    const entries = day.exercises
      .map((ex) => {
        const raw = dayStaged[ex.id];
        const fromLog = todayLogs[ex.id]?.top_weight;
        const weight =
          raw !== undefined && raw !== ""
            ? parseFloat(raw)
            : raw === ""
              ? 0
              : fromLog || 0;
        return {
          exercise_id: ex.id,
          exercise_name: ex.name,
          weight: isNaN(weight) ? 0 : weight,
        };
      })
      .filter((e) => dayStaged[e.exercise_id] !== undefined || todayLogs[e.exercise_id]);

    if (entries.length === 0) {
      Alert.alert("Nothing to save", "Enter at least one weight first.");
      return;
    }
    try {
      setSavingDayId(day.id);
      await api.post("/logs/batch", { date: dateStr, entries });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStaged((s) => ({ ...s, [day.id]: {} }));
      await loadTodayLogs();
    } catch (e: any) {
      Alert.alert("Save failed", e?.message || "");
    } finally {
      setSavingDayId(null);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <View style={styles.headerWrap}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerEyebrow}>WEEKLY SPLIT</Text>
          <Text style={styles.headerTitle}>{split.name?.toUpperCase() || "MY SPLIT"}</Text>
          <Text style={styles.headerSub}>
            {DAY_LABELS[todayIdx]} · {dateStr}
          </Text>
        </View>
        <TouchableOpacity
          testID="reimport-btn"
          activeOpacity={0.8}
          onPress={() => setReimportOpen(true)}
          style={styles.reimportBtn}
        >
          <IconSwap color={theme.accent} size={14} />
          <Text style={styles.reimportText}>IMPORT SPLIT</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        testID="split-scroll"
      >
        {split.days.map((day) => (
          <DayCard
            key={day.id}
            day={day}
            isToday={day.day_index === todayIdx}
            todayLogs={todayLogs}
            staged={staged[day.id] || {}}
            onStagedChange={(exId, v) => setStagedWeight(day.id, exId, v)}
            onAdd={() => setSearchOpen({ day })}
            onEditTap={(ex) => setEditOpen({ day, ex })}
            onDelete={(exId, exName) =>
              Alert.alert(
                "Delete exercise?",
                `Remove "${exName}" from your split?`,
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Delete", style: "destructive", onPress: () => handleDeleteExercise(day, exId) },
                ]
              )
            }
            onSubmit={() => submitDay(day)}
            saving={savingDayId === day.id}
          />
        ))}
      </ScrollView>

      {searchOpen && (
        <ExerciseSearchModal
          day={searchOpen.day}
          onClose={() => setSearchOpen(null)}
          onPick={(name) => {
            handleAddExercise(searchOpen.day, name);
            setSearchOpen(null);
          }}
        />
      )}

      {editOpen && (
        <EditExerciseModal
          ex={editOpen.ex}
          onClose={() => setEditOpen(null)}
          onSave={(updated) => {
            handleEditExercise(editOpen.day, updated);
            setEditOpen(null);
          }}
        />
      )}

      {reimportOpen && (
        <ReimportSheet
          onClose={() => setReimportOpen(false)}
          onDone={() => {
            setReimportOpen(false);
            setRefresh((r) => r + 1);
          }}
        />
      )}
    </SafeAreaView>
  );
}

function weekStartFor(dateStr: string) {
  const d = new Date(dateStr + "T00:00:00");
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
}

// ---------- Day Card ----------

function DayCard({
  day,
  isToday,
  todayLogs,
  staged,
  onStagedChange,
  onAdd,
  onEditTap,
  onDelete,
  onSubmit,
  saving,
}: {
  day: SplitDay;
  isToday: boolean;
  todayLogs: LogMap;
  staged: Record<string, string>;
  onStagedChange: (exId: string, v: string) => void;
  onAdd: () => void;
  onEditTap: (ex: Exercise) => void;
  onDelete: (id: string, name: string) => void;
  onSubmit: () => void;
  saving: boolean;
}) {
  const dirty = Object.keys(staged).some((k) => staged[k] !== undefined);

  return (
    <View style={[styles.dayCard, isToday && styles.dayCardToday]} testID={`day-card-${day.day_index}`}>
      <View style={styles.dayHead}>
        <View style={{ flex: 1 }}>
          <View style={styles.dayLabelRow}>
            <Text style={styles.dayLabel}>{DAY_LABELS[day.day_index]}</Text>
            {isToday && (
              <View style={styles.todayPill}>
                <Text style={styles.todayPillText}>TODAY</Text>
              </View>
            )}
          </View>
          <Text style={styles.dayTitle}>{day.title}</Text>
        </View>
      </View>

      {day.exercises.length === 0 && (
        <Text style={styles.emptyEx}>No exercises yet. Tap "+ ADD EXERCISE" below.</Text>
      )}

      {day.exercises.map((ex) => {
        const log = todayLogs[ex.id];
        const stagedVal = staged[ex.id];
        const placeholderVal = log ? String(log.top_weight) : "";
        const displayVal = stagedVal !== undefined ? stagedVal : placeholderVal;
        return (
          <View key={ex.id} style={styles.exRow}>
            <TouchableOpacity
              testID={`ex-tap-${ex.id}`}
              activeOpacity={0.7}
              onPress={() => onEditTap(ex)}
              style={{ flex: 1, paddingRight: 8 }}
            >
              <View style={styles.exNameRow}>
                <Text style={styles.exName} numberOfLines={2}>{ex.name}</Text>
                <View style={styles.editHint}>
                  <IconEdit color={theme.textMuted} size={11} />
                </View>
              </View>
              <Text style={styles.exMeta}>{ex.sets} × {ex.reps}</Text>
            </TouchableOpacity>
            <View style={styles.kgInputWrap}>
              <TextInput
                testID={`weight-input-${ex.id}`}
                value={displayVal}
                onChangeText={(v) => onStagedChange(ex.id, v)}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={theme.textMuted}
                style={styles.kgInput}
                selectTextOnFocus
              />
              <Text style={styles.kgUnit}>KG</Text>
            </View>
            <TouchableOpacity
              testID={`delete-${ex.id}`}
              onPress={() => onDelete(ex.id, ex.name)}
              activeOpacity={0.6}
              hitSlop={8}
              accessibilityLabel="Remove exercise"
            >
              <IconMinusCircle size={30} />
            </TouchableOpacity>
          </View>
        );
      })}

      <TouchableOpacity
        testID={`add-exercise-${day.day_index}`}
        onPress={onAdd}
        activeOpacity={0.85}
        style={styles.addExerciseBtn}
      >
        <Text style={styles.addExerciseText}>+ ADD EXERCISE</Text>
      </TouchableOpacity>

      {day.exercises.length > 0 && (
        <TouchableOpacity
          testID={`submit-day-${day.day_index}`}
          onPress={onSubmit}
          activeOpacity={0.85}
          disabled={saving || (!dirty && !isToday)}
          style={[
            styles.submitBtn,
            (saving || (!dirty && !isToday)) && { opacity: 0.5 },
          ]}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitBtnText}>
              {isToday
                ? `SUBMIT ${DAY_LABELS[day.day_index]} WORKOUT`
                : "SUBMIT AS TODAY'S WORKOUT"}
            </Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

// ---------- Edit Modal (sets + reps + name) ----------

function EditExerciseModal({
  ex,
  onClose,
  onSave,
}: {
  ex: Exercise;
  onClose: () => void;
  onSave: (ex: Exercise) => void;
}) {
  const [name, setName] = useState(ex.name);
  const [sets, setSets] = useState(String(ex.sets));
  const [reps, setReps] = useState(ex.reps);

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetEyebrow}>EDIT EXERCISE</Text>
              <Text style={styles.sheetTitle} numberOfLines={1}>{ex.name.toUpperCase()}</Text>
            </View>
            <Pressable onPress={onClose} testID="edit-close" hitSlop={12}>
              <Text style={styles.closeChar}>✕</Text>
            </Pressable>
          </View>
          <KeyboardAwareScrollView bottomOffset={20}>
            <Text style={styles.fieldLabel}>NAME</Text>
            <TextInput
              testID="edit-name"
              value={name}
              onChangeText={setName}
              style={styles.fieldInput}
              placeholderTextColor={theme.textMuted}
            />
            <View style={{ flexDirection: "row", gap: 12, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>SETS</Text>
                <TextInput
                  testID="edit-sets"
                  value={sets}
                  onChangeText={setSets}
                  keyboardType="number-pad"
                  style={styles.fieldInput}
                  selectTextOnFocus
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>REPS</Text>
                <TextInput
                  testID="edit-reps"
                  value={reps}
                  onChangeText={setReps}
                  style={styles.fieldInput}
                  placeholder="e.g. 8-12"
                  placeholderTextColor={theme.textMuted}
                  selectTextOnFocus
                />
              </View>
            </View>
            <TouchableOpacity
              testID="edit-save"
              style={styles.bigActionBtn}
              activeOpacity={0.85}
              onPress={() =>
                onSave({
                  ...ex,
                  name: name.trim() || ex.name,
                  sets: parseInt(sets) || ex.sets,
                  reps: reps.trim() || ex.reps,
                })
              }
            >
              <Text style={styles.bigActionText}>SAVE CHANGES</Text>
            </TouchableOpacity>
          </KeyboardAwareScrollView>
        </View>
      </View>
    </Modal>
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
      } catch {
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
            <Pressable onPress={onClose} testID="search-close" hitSlop={12}>
              <Text style={styles.closeChar}>✕</Text>
            </Pressable>
          </View>
          <View style={styles.searchBar}>
            <IconSparkle color={theme.accent} size={16} />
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
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.emptyResults}>
                {q.trim()
                  ? loading
                    ? ""
                    : `No matches. Tap below to add "${q.trim()}" as custom.`
                  : "Search powered by Claude AI."}
              </Text>
            }
            ListFooterComponent={
              q.trim() && !loading ? (
                <TouchableOpacity
                  style={styles.customAdd}
                  onPress={() => onPick(q.trim())}
                  activeOpacity={0.85}
                >
                  <Text style={styles.customAddText}>+ Add "{q.trim()}" as custom</Text>
                </TouchableOpacity>
              ) : null
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`search-result-${item}`}
                style={styles.resultRow}
                onPress={() => onPick(item)}
                activeOpacity={0.85}
              >
                <Text style={styles.resultPlus}>+</Text>
                <Text style={styles.resultText}>{item}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      </View>
    </Modal>
  );
}

// ---------- Re-import Sheet ----------

function ReimportSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"menu" | "text" | "voice">("menu");
  const [textVal, setTextVal] = useState("");
  const [busy, setBusy] = useState(false);

  const saveParsed = async (parsed: Split) => {
    await api.post("/split", parsed);
    onDone();
  };

  const handlePdf = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      setBusy(true);
      const form = new FormData();
      // @ts-ignore RN FormData
      form.append("file", { uri: asset.uri, name: asset.name || "split.pdf", type: "application/pdf" });
      const parsed = await api.postForm("/split/parse-pdf", form);
      await saveParsed(parsed);
    } catch (e: any) {
      Alert.alert("PDF Error", e?.message || "");
    } finally {
      setBusy(false);
    }
  };

  const handleText = async () => {
    if (!textVal.trim()) return;
    try {
      setBusy(true);
      const parsed = await api.post("/split/parse-text", { text: textVal });
      await saveParsed(parsed);
    } catch (e: any) {
      Alert.alert("Parse Error", e?.message || "");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetEyebrow}>REPLACE SPLIT</Text>
              <Text style={styles.sheetTitle}>
                {mode === "menu" ? "CHOOSE METHOD" : mode === "text" ? "TYPE SPLIT" : "VOICE NOTE"}
              </Text>
            </View>
            <Pressable
              onPress={() => (mode === "menu" ? onClose() : setMode("menu"))}
              testID="reimport-close"
              hitSlop={12}
            >
              <Text style={styles.closeChar}>{mode === "menu" ? "✕" : "←"}</Text>
            </Pressable>
          </View>

          {mode === "menu" && (
            <View style={{ gap: 12, marginTop: 8 }}>
              <Text style={styles.modalHint}>This will replace your current split.</Text>
              <TouchableOpacity
                testID="reimport-pdf"
                onPress={handlePdf}
                disabled={busy}
                activeOpacity={0.85}
                style={[styles.bigActionBtn, busy && { opacity: 0.5 }]}
              >
                <IconDocument color="#fff" size={18} />
                <Text style={styles.bigActionText}>UPLOAD PDF</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="reimport-type"
                onPress={() => setMode("text")}
                disabled={busy}
                activeOpacity={0.85}
                style={[styles.bigActionBtnGhost, busy && { opacity: 0.5 }]}
              >
                <IconEdit color="#fff" size={20} />
                <Text style={styles.bigActionTextGhost}>TYPE SPLIT</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="reimport-voice"
                onPress={() => setMode("voice")}
                disabled={busy}
                activeOpacity={0.85}
                style={[styles.bigActionBtnGhost, busy && { opacity: 0.5 }]}
              >
                <IconMic color="#fff" size={18} />
                <Text style={styles.bigActionTextGhost}>VOICE NOTE</Text>
              </TouchableOpacity>
              {busy && (
                <View style={{ alignItems: "center", marginTop: 12 }}>
                  <ActivityIndicator color={theme.accent} />
                  <Text style={{ color: theme.textDim, marginTop: 6, fontSize: 12 }}>
                    AI is parsing…
                  </Text>
                </View>
              )}
            </View>
          )}

          {mode === "text" && (
            <KeyboardAwareScrollView bottomOffset={20}>
              <Text style={styles.modalHint}>Paste or type your weekly split.</Text>
              <TextInput
                testID="reimport-text-input"
                value={textVal}
                onChangeText={setTextVal}
                multiline
                placeholder={"Day 1 - Chest + Triceps\n- Bench Press 3x6-10\n..."}
                placeholderTextColor={theme.textMuted}
                style={styles.textArea}
              />
              <TouchableOpacity
                testID="reimport-text-submit"
                style={[styles.bigActionBtn, busy && { opacity: 0.5 }]}
                disabled={busy}
                onPress={handleText}
                activeOpacity={0.85}
              >
                {busy ? <ActivityIndicator color="#fff" /> : (
                  <>
                    <IconSparkle color="#fff" size={16} />
                    <Text style={styles.bigActionText}>PARSE WITH AI</Text>
                  </>
                )}
              </TouchableOpacity>
            </KeyboardAwareScrollView>
          )}

          {mode === "voice" && (
            <VoiceCapture
              onTranscript={(text) => {
                setTextVal(text);
                setMode("text");
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

// ---------- Voice Capture ----------

function VoiceCapture({ onTranscript }: { onTranscript: (text: string) => void }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState<boolean | null>(null);

  useEffect(() => {
    (async () => {
      const r = await requestRecordingPermissionsAsync();
      setPerm(r.granted);
      if (r.granted && Platform.OS !== "web") {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      }
    })();
  }, []);

  const start = async () => {
    try {
      await recorder.prepareToRecordAsync();
      recorder.record();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e: any) {
      Alert.alert("Mic Error", e?.message || "");
    }
  };

  const stop = async () => {
    try {
      setBusy(true);
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error("No recording");
      const form = new FormData();
      const name = uri.split("/").pop() || "voice.m4a";
      // @ts-ignore
      form.append("file", { uri, name, type: "audio/m4a" });
      const res = await api.postForm("/transcribe", form);
      onTranscript(res.text || "");
    } catch (e: any) {
      Alert.alert("Transcribe Error", e?.message || "");
    } finally {
      setBusy(false);
    }
  };

  const seconds = Math.floor((state.durationMillis || 0) / 1000);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const recording = state.isRecording;

  return (
    <View style={{ alignItems: "center", paddingVertical: 24, gap: 18 }}>
      {perm === false && (
        <Text style={[styles.modalHint, { color: theme.red, textAlign: "center" }]}>
          Mic permission denied. Enable it in Settings.
        </Text>
      )}
      <Text style={styles.voiceBigTimer}>
        {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
      </Text>
      <WaveformBars active={recording} />
      <Text style={[styles.modalHint, { textAlign: "center" }]}>
        Say your split day by day. E.g. "Day one chest and triceps, bench press 3 sets of 8 to 10..."
      </Text>
      <TouchableOpacity
        testID="voice-record-btn"
        disabled={busy || perm === false}
        onPress={recording ? stop : start}
        activeOpacity={0.85}
        style={[
          styles.recordBigBtn,
          recording && { backgroundColor: theme.red, borderColor: theme.red },
          busy && { opacity: 0.6 },
        ]}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.recordBigText}>{recording ? "STOP" : "RECORD"}</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

function WaveformBars({ active }: { active: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const i = setInterval(() => setTick((t) => t + 1), 120);
    return () => clearInterval(i);
  }, [active]);
  const heights = Array.from({ length: 19 }).map((_, i) => {
    const seed = (i * 37 + tick * 13) % 100;
    return active ? 10 + (seed % 50) : 6;
  });
  return (
    <View style={styles.waveRow}>
      {heights.map((h, i) => (
        <View
          key={i}
          style={{
            width: 3,
            height: h,
            borderRadius: 2,
            backgroundColor: active ? theme.accent : "rgba(255,255,255,0.2)",
          }}
        />
      ))}
    </View>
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
    gap: 12,
  },
  headerEyebrow: { color: theme.accent, letterSpacing: 3, fontSize: 10, fontWeight: "800" },
  headerTitle: {
    color: "#fff",
    fontSize: 26,
    fontWeight: "900",
    letterSpacing: -0.5,
    textTransform: "uppercase",
    marginTop: 2,
  },
  headerSub: { color: theme.textDim, fontSize: 12, marginTop: 4, letterSpacing: 2 },
  reimportBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: theme.accent,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "rgba(0,122,255,0.08)",
  },
  reimportText: { color: theme.accent, fontSize: 10, letterSpacing: 1.5, fontWeight: "800" },

  dayCard: {
    marginHorizontal: 18,
    marginBottom: 14,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 16,
  },
  dayCardToday: { borderColor: theme.accent, backgroundColor: "rgba(0,122,255,0.05)" },
  dayHead: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  dayLabelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dayLabel: { color: theme.accent, letterSpacing: 3, fontSize: 11, fontWeight: "800" },
  todayPill: {
    backgroundColor: theme.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  todayPillText: { color: "#fff", fontSize: 8, fontWeight: "900", letterSpacing: 1.2 },
  dayTitle: { color: "#fff", fontSize: 17, fontWeight: "800", marginTop: 2 },
  emptyEx: { color: theme.textMuted, fontSize: 12, paddingVertical: 8 },

  exRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderColor: theme.border,
    gap: 8,
  },
  exNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  exName: { color: "#fff", fontSize: 14, fontWeight: "600", flexShrink: 1 },
  editHint: { opacity: 0.6 },
  exMeta: { color: theme.textDim, fontSize: 10, marginTop: 3, letterSpacing: 0.5 },

  kgInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.card2,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    width: 80,
  },
  kgInput: {
    flex: 1,
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
    padding: 0,
    textAlign: "center",
  },
  kgUnit: { color: theme.textMuted, fontSize: 9, fontWeight: "800", marginLeft: 2 },

  addExerciseBtn: {
    marginTop: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 6,
    borderStyle: "dashed",
    alignItems: "center",
  },
  addExerciseText: { color: theme.accent, fontSize: 11, letterSpacing: 2, fontWeight: "800" },

  submitBtn: {
    marginTop: 12,
    backgroundColor: theme.accent,
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: "center",
  },
  submitBtnText: { color: "#fff", letterSpacing: 1.8, fontWeight: "800", fontSize: 12 },

  // Modal common
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: theme.surface,
    borderTopWidth: 1,
    borderColor: theme.border,
    padding: 20,
    minHeight: "60%",
    maxHeight: "92%",
  },
  sheetHead: { flexDirection: "row", alignItems: "flex-start", marginBottom: 14 },
  sheetEyebrow: { color: theme.accent, letterSpacing: 3, fontSize: 10, fontWeight: "800" },
  sheetTitle: { color: "#fff", fontSize: 20, fontWeight: "900", letterSpacing: -0.3, marginTop: 4 },
  closeChar: { color: "#fff", fontSize: 22, fontWeight: "700", paddingHorizontal: 4 },

  modalHint: { color: theme.textDim, fontSize: 13, lineHeight: 19 },
  textArea: {
    minHeight: 220,
    color: "#fff",
    backgroundColor: theme.card,
    padding: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.border,
    fontSize: 14,
    textAlignVertical: "top",
    marginTop: 8,
  },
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

  bigActionBtn: {
    backgroundColor: theme.accent,
    paddingVertical: 16,
    borderRadius: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 18,
  },
  bigActionText: { color: "#fff", fontWeight: "800", letterSpacing: 2, fontSize: 13 },
  bigActionBtnGhost: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: theme.border,
    paddingVertical: 16,
    borderRadius: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  bigActionTextGhost: { color: "#fff", fontWeight: "800", letterSpacing: 2, fontSize: 13 },

  // Search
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
  emptyResults: {
    color: theme.textMuted,
    fontSize: 13,
    paddingVertical: 16,
    textAlign: "center",
  },
  customAdd: { paddingVertical: 14, alignItems: "center", borderTopWidth: 1, borderColor: theme.border },
  customAddText: { color: theme.accent, fontSize: 13, fontWeight: "700" },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: theme.border,
  },
  resultPlus: {
    color: theme.accent,
    fontSize: 22,
    fontWeight: "700",
    width: 20,
    textAlign: "center",
  },
  resultText: { color: "#fff", fontSize: 15 },

  // Voice
  waveRow: { flexDirection: "row", alignItems: "center", gap: 3, height: 60 },
  voiceBigTimer: { color: "#fff", fontSize: 48, fontWeight: "900", letterSpacing: 2 },
  recordBigBtn: {
    paddingHorizontal: 38,
    paddingVertical: 16,
    borderRadius: 6,
    backgroundColor: theme.accent,
    borderWidth: 2,
    borderColor: theme.accent,
  },
  recordBigText: { color: "#fff", fontWeight: "900", letterSpacing: 3, fontSize: 14 },
});
