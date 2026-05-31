// Centralized theme tokens (dark + Volt Blue).
export const theme = {
  bg: "#000000",
  surface: "#0A0A0A",
  card: "#121212",
  card2: "#1A1A1A",
  border: "rgba(255,255,255,0.10)",
  borderStrong: "rgba(255,255,255,0.18)",
  text: "#FFFFFF",
  textDim: "#A1A1AA",
  textMuted: "#52525B",
  accent: "#007AFF",
  accentGlow: "rgba(0,122,255,0.35)",
  green: "#10B981",
  greenBg: "rgba(16,185,129,0.12)",
  yellow: "#EAB308",
  yellowBg: "rgba(234,179,8,0.12)",
  red: "#EF4444",
  redBg: "rgba(239,68,68,0.12)",
};

export const DAY_LABELS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

export const STATUS_LABEL: Record<string, string> = {
  consistent_increment: "PROGRESSING",
  slow_progress: "MAINTAINING",
  lacking: "LAGGING",
};

export function statusColor(status?: string) {
  switch (status) {
    case "consistent_increment":
      return { fg: theme.green, bg: theme.greenBg };
    case "lacking":
      return { fg: theme.red, bg: theme.redBg };
    default:
      return { fg: theme.yellow, bg: theme.yellowBg };
  }
}
