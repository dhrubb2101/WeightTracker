import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import {
  useAudioRecorder,
  useAudioRecorderState,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  RecordingPresets,
} from "expo-audio";

import { api } from "@/src/api";
import { theme } from "@/src/theme";
import type { Split } from "@/src/types";
import { IconDocument, IconEdit, IconMic, IconSparkle } from "@/src/icons";

const ONBOARD_BG =
  "https://images.unsplash.com/photo-1637430308606-86576d8fef3c?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAzMzV8MHwxfHNlYXJjaHwxfHxkYXJrJTIwZ3ltJTIwZXF1aXBtZW50JTIwbW9vZHl8ZW58MHx8fHwxNzgwMjEzNzgyfDA&ixlib=rb-4.1.0&q=85";

export default function Onboarding() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [textModal, setTextModal] = useState(false);
  const [voiceModal, setVoiceModal] = useState(false);
  const [textInput, setTextInput] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const s = await api.get("/split");
        if (s && s.days?.length) {
          router.replace("/(tabs)/split");
          return;
        }
      } catch {}
      setChecking(false);
    })();
  }, [router]);

  const saveSplit = async (parsed: Split) => {
    const saved = await api.post("/split", parsed);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace("/(tabs)/split");
    return saved;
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
      // @ts-ignore RN FormData accepts {uri, name, type}
      form.append("file", {
        uri: asset.uri,
        name: asset.name || "split.pdf",
        type: "application/pdf",
      });
      const parsed = await api.postForm("/split/parse-pdf", form);
      await saveSplit(parsed);
    } catch (e: any) {
      Alert.alert("PDF Error", e?.message || "Could not parse PDF");
    } finally {
      setBusy(false);
    }
  };

  const handleText = async () => {
    if (!textInput.trim()) return;
    try {
      setBusy(true);
      const parsed = await api.post("/split/parse-text", { text: textInput });
      setTextModal(false);
      setTextInput("");
      await saveSplit(parsed);
    } catch (e: any) {
      Alert.alert("Parse Error", e?.message || "Could not parse text");
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <View style={[styles.full, { backgroundColor: theme.bg }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

  return (
    <ImageBackground
      source={{ uri: ONBOARD_BG }}
      style={styles.bg}
      imageStyle={{ opacity: 0.55 }}
    >
      <View style={styles.overlay} />
      <SafeAreaView style={styles.full} edges={["top", "bottom"]}>
        <View style={styles.topRow}>
          <View style={styles.brandDot} />
          <Text style={styles.brand}>GAINZ LOG</Text>
        </View>

        <View style={{ flex: 1 }} />

        <View style={styles.heroBlock}>
          <Text style={styles.heroEyebrow}>BUILT FOR LIFTERS</Text>
          <Text style={styles.heroTitle}>TRACK EVERY{"\n"}REP. EVERY KILO.</Text>
          <Text style={styles.heroSub}>
            Drop your split. Log your sessions. See where you're progressing —
            and where you're slacking.
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              testID="onboard-pdf-btn"
              style={[styles.actionBtn, styles.actionPrimary]}
              activeOpacity={0.85}
              onPress={handlePdf}
              disabled={busy}
            >
              <IconDocument color="#fff" size={20} />
              <Text style={styles.actionPrimaryText}>UPLOAD PDF</Text>
            </TouchableOpacity>

            <View style={styles.actionRow}>
              <TouchableOpacity
                testID="onboard-type-btn"
                style={[styles.actionBtn, styles.actionGhost, { flex: 1 }]}
                activeOpacity={0.85}
                onPress={() => setTextModal(true)}
                disabled={busy}
              >
                <IconEdit color="#fff" size={18} />
                <Text style={styles.actionGhostText}>TYPE</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="onboard-voice-btn"
                style={[styles.actionBtn, styles.actionGhost, { flex: 1 }]}
                activeOpacity={0.85}
                onPress={() => setVoiceModal(true)}
                disabled={busy}
              >
                <IconMic color="#fff" size={18} />
                <Text style={styles.actionGhostText}>VOICE</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {busy && (
          <View style={styles.busyOverlay} pointerEvents="auto">
            <ActivityIndicator color={theme.accent} size="large" />
            <Text style={styles.busyText}>AI is parsing your split…</Text>
          </View>
        )}
      </SafeAreaView>

      <TypeSplitModal
        visible={textModal}
        value={textInput}
        onChange={setTextInput}
        onClose={() => setTextModal(false)}
        onSubmit={handleText}
        busy={busy}
      />
      <VoiceModal
        visible={voiceModal}
        onClose={() => setVoiceModal(false)}
        onTranscript={async (text) => {
          setVoiceModal(false);
          setTextInput(text);
          setTextModal(true);
        }}
      />
    </ImageBackground>
  );
}

// ---------- Type modal ----------

function TypeSplitModal({
  visible,
  value,
  onChange,
  onClose,
  onSubmit,
  busy,
}: {
  visible: boolean;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
  onSubmit: () => void;
  busy: boolean;
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>TYPE YOUR SPLIT</Text>
            <Pressable onPress={onClose} testID="type-modal-close" hitSlop={12}>
              <Text style={styles.closeChar}>✕</Text>
            </Pressable>
          </View>
          <Text style={styles.modalHint}>
            Paste or type your weekly split. AI will structure it.
          </Text>
          <TextInput
            testID="type-modal-input"
            value={value}
            onChangeText={onChange}
            multiline
            placeholder={"Day 1 - Chest + Biceps\n- Incline DB Press 2x6-10\n- Cable Flyes 2x10-15\n..."}
            placeholderTextColor={theme.textMuted}
            style={styles.textArea}
          />
          <TouchableOpacity
            testID="type-modal-submit"
            style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
            disabled={busy}
            onPress={onSubmit}
            activeOpacity={0.85}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <IconSparkle color="#fff" size={16} />
                <Text style={styles.primaryBtnText}>PARSE WITH AI</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ---------- Voice modal ----------

function VoiceModal({
  visible,
  onClose,
  onTranscript,
}: {
  visible: boolean;
  onClose: () => void;
  onTranscript: (text: string) => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState<boolean | null>(null);

  useEffect(() => {
    if (!visible) return;
    (async () => {
      const r = await requestRecordingPermissionsAsync();
      setPerm(r.granted);
      if (r.granted && Platform.OS !== "web") {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      }
    })();
  }, [visible]);

  const start = async () => {
    try {
      await recorder.prepareToRecordAsync();
      recorder.record();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e: any) {
      Alert.alert("Mic Error", e?.message || "Could not start recording");
    }
  };

  const stop = async () => {
    try {
      setBusy(true);
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error("No recording captured");
      const form = new FormData();
      const name = uri.split("/").pop() || "voice.m4a";
      // @ts-ignore RN FormData
      form.append("file", { uri, name, type: "audio/m4a" });
      const res = await api.postForm("/transcribe", form);
      onTranscript(res.text || "");
    } catch (e: any) {
      Alert.alert("Transcribe Error", e?.message || "Failed");
    } finally {
      setBusy(false);
    }
  };

  const seconds = Math.floor((state.durationMillis || 0) / 1000);
  const recording = state.isRecording;

  return (
    <Modal visible={visible} animationType="fade" transparent>
      <View style={styles.voiceBackdrop}>
        <View style={styles.voiceHeader}>
          <Pressable onPress={onClose} testID="voice-modal-close" hitSlop={12}>
            <Text style={[styles.closeChar, { fontSize: 28 }]}>✕</Text>
          </Pressable>
        </View>
        <View style={styles.voiceContent}>
          <Text style={styles.voiceTitle}>
            {recording ? "RECORDING…" : busy ? "TRANSCRIBING…" : "TAP TO RECORD"}
          </Text>
          <Text style={styles.voiceTimer}>{formatTime(seconds)}</Text>

          <WaveformBars active={recording} />

          {perm === false ? (
            <Text style={styles.voiceHint}>
              Microphone permission denied. Enable it in settings to record.
            </Text>
          ) : (
            <Text style={styles.voiceHint}>
              Say your split day by day. e.g. "Day 1 chest and biceps, incline dumbbell press 3 sets of 8 to 10…"
            </Text>
          )}

          <TouchableOpacity
            testID="voice-record-btn"
            disabled={busy || perm === false}
            onPress={recording ? stop : start}
            activeOpacity={0.85}
            style={[
              styles.recordBtn,
              recording && { backgroundColor: theme.red, borderColor: theme.red },
              busy && { opacity: 0.6 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontSize: 16, fontWeight: "900", letterSpacing: 2 }}>
                {recording ? "STOP" : "REC"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function WaveformBars({ active }: { active: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const i = setInterval(() => setTick((t) => t + 1), 120);
    return () => clearInterval(i);
  }, [active]);
  const heights = Array.from({ length: 21 }).map((_, i) => {
    const seed = (i * 37 + tick * 13) % 100;
    const base = active ? 12 + (seed % 56) : 6;
    return base;
  });
  return (
    <View style={styles.waveRow}>
      {heights.map((h, i) => (
        <View
          key={i}
          style={[
            styles.waveBar,
            {
              height: h,
              backgroundColor: active ? theme.accent : "rgba(255,255,255,0.2)",
              shadowColor: theme.accent,
              shadowOpacity: active ? 0.5 : 0,
              shadowRadius: 8,
            },
          ]}
        />
      ))}
    </View>
  );
}

// ---------- Styles ----------

const styles = StyleSheet.create({
  full: { flex: 1 },
  bg: { flex: 1, backgroundColor: "#000" },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.65)" },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 8,
    gap: 10,
  },
  brandDot: {
    width: 10,
    height: 10,
    backgroundColor: theme.accent,
    borderRadius: 2,
  },
  brand: {
    color: "#fff",
    letterSpacing: 4,
    fontWeight: "800",
    fontSize: 13,
  },
  heroBlock: { paddingHorizontal: 24, paddingBottom: 32 },
  heroEyebrow: {
    color: theme.accent,
    letterSpacing: 3,
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 12,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 42,
    lineHeight: 46,
    fontWeight: "900",
    letterSpacing: -1,
    textTransform: "uppercase",
  },
  heroSub: {
    color: theme.textDim,
    fontSize: 15,
    marginTop: 14,
    lineHeight: 22,
  },
  actions: { marginTop: 28, gap: 12 },
  actionRow: { flexDirection: "row", gap: 12 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 6,
    gap: 10,
  },
  actionPrimary: { backgroundColor: theme.accent },
  actionPrimaryText: {
    color: "#fff",
    fontWeight: "800",
    letterSpacing: 2,
    fontSize: 13,
  },
  actionGhost: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: theme.border,
  },
  actionGhostText: {
    color: "#fff",
    fontWeight: "700",
    letterSpacing: 2,
    fontSize: 12,
  },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  busyText: { color: "#fff", letterSpacing: 2, fontSize: 12 },
  // Type modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: theme.surface,
    borderTopWidth: 1,
    borderColor: theme.border,
    padding: 24,
    gap: 14,
    minHeight: "70%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    color: "#fff",
    letterSpacing: 3,
    fontWeight: "800",
    fontSize: 14,
  },
  modalHint: { color: theme.textDim, fontSize: 13 },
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
  },
  primaryBtn: {
    backgroundColor: theme.accent,
    paddingVertical: 16,
    borderRadius: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  closeChar: {
    color: "#fff",
    fontSize: 22,
    fontWeight: "700",
    paddingHorizontal: 4,
  },
  primaryBtnText: {
    color: "#fff",
    fontWeight: "800",
    letterSpacing: 2,
    fontSize: 13,
  },
  // Voice modal
  voiceBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
  },
  voiceHeader: {
    paddingTop: 60,
    paddingHorizontal: 24,
    alignItems: "flex-end",
  },
  voiceContent: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 24,
  },
  voiceTitle: {
    color: "#fff",
    letterSpacing: 4,
    fontWeight: "800",
    fontSize: 14,
  },
  voiceTimer: {
    color: "#fff",
    fontSize: 56,
    fontWeight: "900",
    letterSpacing: 2,
  },
  waveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 70,
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
  },
  voiceHint: {
    color: theme.textDim,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 320,
  },
  recordBtn: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: theme.accent,
    borderWidth: 4,
    borderColor: theme.accentGlow,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: theme.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 30,
  },
});
