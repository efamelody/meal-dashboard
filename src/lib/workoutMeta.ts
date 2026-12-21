import {
  ArrowDown,
  ArrowUp,
  Flame,
  HeartPulse,
  Layers,
  Moon,
  PersonStanding,
  Target,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type {
  ActivityType,
  Exercise,
  ExerciseCategory,
  ExerciseEquipment,
  WorkoutFocusKey,
} from "./types"

export const WORKOUT_FOCUSES: WorkoutFocusKey[] = [
  "lower_body",
  "upper_body",
  "core",
  "cardio",
  "pilates",
  "full_body",
  "cardio_core",
  "rest",
]

export const WORKOUT_FOCUS_LABELS: Record<WorkoutFocusKey, string> = {
  lower_body: "Lower Body",
  upper_body: "Upper Body",
  core: "Core",
  cardio: "Cardio",
  pilates: "Pilates",
  full_body: "Full Body",
  cardio_core: "Cardio + Core",
  rest: "Rest & Recover",
}

export const WORKOUT_FOCUS_SHORT_LABELS: Record<WorkoutFocusKey, string> = {
  lower_body: "Lower",
  upper_body: "Upper",
  core: "Core",
  cardio: "Cardio",
  pilates: "Pilates",
  full_body: "Full body",
  cardio_core: "Cardio + Core",
  rest: "Rest",
}

export const WORKOUT_FOCUS_ICONS: Record<WorkoutFocusKey, LucideIcon> = {
  lower_body: ArrowDown,
  upper_body: ArrowUp,
  core: Target,
  cardio: HeartPulse,
  pilates: PersonStanding,
  full_body: Layers,
  cardio_core: Flame,
  rest: Moon,
}

export const WORKOUT_FOCUS_TONES: Record<WorkoutFocusKey, string> = {
  lower_body: "bg-sage text-[#4c6240]",
  upper_body: "bg-blue-soft text-[#3f5b78]",
  core: "bg-sand text-[#8a5a38]",
  cardio: "bg-[#f6e3e1] text-[#a85a50]",
  pilates: "bg-[#efe7f2] text-[#6e5578]",
  full_body: "bg-sage text-[#4c6240]",
  cardio_core: "bg-sand text-[#8a5a38]",
  rest: "bg-muted text-muted-foreground",
}

export const EXERCISE_CATEGORIES: ExerciseCategory[] = [
  "lower_body",
  "upper_body",
  "core",
  "cardio",
  "pilates",
  "full_body",
]

export const EXERCISE_CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  lower_body: "Lower body",
  upper_body: "Upper body",
  core: "Core",
  cardio: "Cardio",
  pilates: "Pilates",
  full_body: "Full body",
}

export const EXERCISE_EQUIPMENTS: ExerciseEquipment[] = [
  "bodyweight",
  "dumbbell",
  "fabric_band",
  "long_pilates_band",
  "studio",
]

export const EXERCISE_EQUIPMENT_LABELS: Record<ExerciseEquipment, string> = {
  bodyweight: "Bodyweight",
  dumbbell: "Dumbbell",
  fabric_band: "Fabric band",
  long_pilates_band: "Long pilates band",
  studio: "Studio",
}

const EQUIPMENT_SHORT_LABELS: Record<ExerciseEquipment, string> = {
  bodyweight: "Bodyweight",
  dumbbell: "Dumbbell",
  fabric_band: "Band",
  long_pilates_band: "Pilates band",
  studio: "Studio",
}

export interface FocusRule {
  categories: ExerciseCategory[]
  mode: "priority" | "balanced"
}

export const FOCUS_RULES: Record<WorkoutFocusKey, FocusRule> = {
  lower_body: { categories: ["lower_body", "full_body"], mode: "priority" },
  upper_body: { categories: ["upper_body", "full_body"], mode: "priority" },
  core: { categories: ["core"], mode: "priority" },
  cardio: { categories: ["cardio"], mode: "priority" },
  pilates: { categories: ["pilates", "core"], mode: "priority" },
  full_body: {
    categories: [
      "full_body",
      "lower_body",
      "upper_body",
      "core",
      "pilates",
      "cardio",
    ],
    mode: "balanced",
  },
  cardio_core: { categories: ["cardio", "core"], mode: "balanced" },
  rest: { categories: [], mode: "priority" },
}

export const DEFAULT_WORKOUT_SPLIT: WorkoutFocusKey[] = [
  "lower_body",
  "cardio_core",
  "pilates",
  "upper_body",
  "rest",
  "full_body",
  "rest",
]

export const FOCUS_TO_ACTIVITY_TYPE: Record<WorkoutFocusKey, ActivityType> = {
  lower_body: "strength",
  upper_body: "strength",
  core: "strength",
  pilates: "strength",
  full_body: "strength",
  cardio: "cardio",
  cardio_core: "cardio",
  rest: "other",
}

export type StarterExercise = Omit<Exercise, "id" | "user_id" | "created_at">

export const STARTER_EXERCISES: StarterExercise[] = [
  {
    name: "Donkey Kicks",
    category: "lower_body",
    equipment: "fabric_band",
    default_sets: 3,
    default_reps: "12/side",
    notes: null,
  },
  {
    name: "Banded Glute Bridges",
    category: "lower_body",
    equipment: "fabric_band",
    default_sets: 3,
    default_reps: "15",
    notes: null,
  },
  {
    name: "Goblet Squats",
    category: "lower_body",
    equipment: "dumbbell",
    default_sets: 3,
    default_reps: "10",
    notes: null,
  },
  {
    name: "Bent-Over Dumbbell Rows",
    category: "upper_body",
    equipment: "dumbbell",
    default_sets: 3,
    default_reps: "12",
    notes: null,
  },
  {
    name: "Dumbbell Shoulder Press",
    category: "upper_body",
    equipment: "dumbbell",
    default_sets: 3,
    default_reps: "10",
    notes: null,
  },
  {
    name: "Incline Push-Ups",
    category: "upper_body",
    equipment: "bodyweight",
    default_sets: 3,
    default_reps: "8",
    notes: null,
  },
  {
    name: "Dead Bug",
    category: "core",
    equipment: "bodyweight",
    default_sets: 3,
    default_reps: "10/side",
    notes: null,
  },
  {
    name: "Plank",
    category: "core",
    equipment: "bodyweight",
    default_sets: 3,
    default_reps: "30 sec",
    notes: null,
  },
  {
    name: "Pilates Band Frog",
    category: "pilates",
    equipment: "long_pilates_band",
    default_sets: 3,
    default_reps: "12",
    notes: null,
  },
  {
    name: "Reformer Pilates Flow",
    category: "pilates",
    equipment: "studio",
    default_sets: 1,
    default_reps: "class",
    notes: null,
  },
  {
    name: "Brisk Walk",
    category: "cardio",
    equipment: "bodyweight",
    default_sets: 1,
    default_reps: "15 min",
    notes: null,
  },
  {
    name: "Dumbbell Thrusters",
    category: "full_body",
    equipment: "dumbbell",
    default_sets: 3,
    default_reps: "10",
    notes: null,
  },
  {
    name: "Mountain Climbers",
    category: "full_body",
    equipment: "bodyweight",
    default_sets: 3,
    default_reps: "30 sec",
    notes: null,
  },
]

export function summarizeEquipment(
  exercises: Array<Pick<Exercise, "equipment">>,
): string {
  const seen: ExerciseEquipment[] = []
  for (const exercise of exercises) {
    if (!seen.includes(exercise.equipment)) seen.push(exercise.equipment)
  }
  const meaningful =
    seen.length > 1 ? seen.filter((eq) => eq !== "bodyweight") : seen
  return meaningful.map((eq) => EQUIPMENT_SHORT_LABELS[eq]).join(" + ")
}
