// Lightweight View-based icons so the app never depends on @expo/vector-icons CDN fonts
// (Expo Go often fails to fetch ionicons font and spams "Font file empty" errors).

import { StyleSheet, Text, View } from "react-native";
import { theme } from "./theme";

type IconProps = { color?: string; size?: number };

// Minus inside a translucent red circle — delete affordance.
export function IconMinusCircle({ color = theme.red, size = 28 }: IconProps) {
  return (
    <View
      style={[
        styles.minusCircle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: "rgba(239,68,68,0.12)",
          borderColor: "rgba(239,68,68,0.45)",
        },
      ]}
    >
      <View
        style={{
          width: size * 0.45,
          height: 2,
          backgroundColor: color,
          borderRadius: 1,
        }}
      />
    </View>
  );
}

// Stack of 3 horizontal lines (grid/split tab icon)
export function IconSplit({ color = "#fff", size = 22 }: IconProps) {
  const bar = (top: number, w: number) => (
    <View
      key={top}
      style={{
        position: "absolute",
        top,
        left: 0,
        width: w,
        height: 2,
        backgroundColor: color,
        borderRadius: 1,
      }}
    />
  );
  return (
    <View style={{ width: size, height: size, justifyContent: "center" }}>
      {bar(4, size)}
      {bar(size / 2 - 1, size * 0.7)}
      {bar(size - 6, size * 0.85)}
    </View>
  );
}

// Diagonal arrow rising = progress
export function IconTrendUp({ color = "#fff", size = 22 }: IconProps) {
  return (
    <View style={{ width: size, height: size }}>
      <Text
        style={{
          color,
          fontSize: size,
          fontWeight: "900",
          lineHeight: size,
          textAlign: "center",
        }}
      >
        ↗
      </Text>
    </View>
  );
}

// 4-point sparkle for summary
export function IconSparkle({ color = "#fff", size = 22 }: IconProps) {
  return (
    <View style={{ width: size, height: size }}>
      <Text
        style={{
          color,
          fontSize: size * 0.95,
          fontWeight: "900",
          lineHeight: size,
          textAlign: "center",
        }}
      >
        ✦
      </Text>
    </View>
  );
}

// Round mic outline icon (View-only)
export function IconMic({ color = "#fff", size = 22 }: IconProps) {
  return (
    <View style={{ width: size, height: size, alignItems: "center" }}>
      <View
        style={{
          width: size * 0.45,
          height: size * 0.6,
          borderRadius: size * 0.225,
          backgroundColor: color,
          marginTop: 2,
        }}
      />
      <View
        style={{
          width: size * 0.7,
          height: 2,
          backgroundColor: color,
          marginTop: 2,
          borderRadius: 1,
        }}
      />
    </View>
  );
}

// Document-like icon
export function IconDocument({ color = "#fff", size = 22 }: IconProps) {
  return (
    <View
      style={{
        width: size * 0.7,
        height: size,
        borderWidth: 2,
        borderColor: color,
        borderRadius: 3,
        padding: 2,
        justifyContent: "space-evenly",
        alignSelf: "center",
      }}
    >
      <View style={{ height: 1.5, backgroundColor: color, marginVertical: 1 }} />
      <View style={{ height: 1.5, backgroundColor: color, marginVertical: 1 }} />
      <View style={{ height: 1.5, backgroundColor: color, marginVertical: 1, width: "70%" }} />
    </View>
  );
}

// Pencil = edit
export function IconEdit({ color = "#fff", size = 22 }: IconProps) {
  return (
    <View style={{ width: size, height: size }}>
      <Text
        style={{
          color,
          fontSize: size,
          fontWeight: "700",
          lineHeight: size,
          textAlign: "center",
        }}
      >
        ✎
      </Text>
    </View>
  );
}

// Two-way arrow for "swap/import" actions
export function IconSwap({ color = "#fff", size = 18 }: IconProps) {
  return (
    <View style={{ width: size, height: size }}>
      <Text style={{ color, fontSize: size, fontWeight: "800", lineHeight: size, textAlign: "center" }}>
        ⇄
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  minusCircle: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
});
