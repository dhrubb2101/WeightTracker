// Shared types for the workout tracker.

export type Exercise = {
  id: string;
  name: string;
  sets: number;
  reps: string;
};

export type SplitDay = {
  id: string;
  day_index: number; // 0..6 (Mon=0)
  title: string;
  exercises: Exercise[];
};

export type Split = {
  id: string;
  name: string;
  days: SplitDay[];
  is_active: boolean;
  created_at?: string;
};

export type SetEntry = { weight: number; reps: number };

export type WorkoutLog = {
  id: string;
  exercise_id: string;
  exercise_name: string;
  date: string; // YYYY-MM-DD
  day_of_week: number;
  sets: SetEntry[];
  top_weight: number;
};

export type WeeklySummary = {
  week_start: string;
  muscle_groups: string[];
  muscle_groups_summary: string;
  overall_status: "consistent_increment" | "slow_progress" | "lacking";
  overall_summary: string;
  days: {
    day_index: number;
    day_title: string;
    muscles_focused: string[];
    exercises: {
      name: string;
      status: string;
      this_week?: number;
      last_week?: number;
      note?: string;
      recommendation?: string;
    }[];
    day_conclusion: string;
  }[];
};
