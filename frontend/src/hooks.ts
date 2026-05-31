import { useEffect, useState } from "react";

import { api } from "./api";
import type { Split } from "./types";

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function todayDayIndex(): number {
  // 0 = Monday, 6 = Sunday
  const js = new Date().getDay(); // 0 = Sunday
  return (js + 6) % 7;
}

export function mondayISO(): string {
  const d = new Date();
  const offset = (d.getDay() + 6) % 7; // days since Monday
  d.setDate(d.getDate() - offset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function useActiveSplit(refreshKey: number = 0): {
  split: Split | null;
  loading: boolean;
  reload: () => Promise<void>;
} {
  const [split, setSplit] = useState<Split | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    try {
      const s = await api.get("/split");
      setSplit(s || null);
    } catch (e) {
      setSplit(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  return { split, loading, reload };
}
