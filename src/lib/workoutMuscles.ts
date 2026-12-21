import type { Exercise, ExerciseCategory, WorkoutDayView } from "./types"

export type MuscleGroup =
  | "chest"
  | "shoulders"
  | "arms"
  | "core"
  | "upper_back"
  | "lower_back"
  | "glutes"
  | "quads"
  | "hamstrings"
  | "calves"

export const MUSCLE_GROUPS: MuscleGroup[] = [
  "chest",
  "shoulders",
  "arms",
  "core",
  "upper_back",
  "lower_back",
  "glutes",
  "quads",
  "hamstrings",
  "calves",
]

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: "Chest",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
  upper_back: "Upper back",
  lower_back: "Lower back",
  glutes: "Glutes",
  quads: "Quads",
  hamstrings: "Hamstrings",
  calves: "Calves",
}

export interface MuscleFocus {
  primary: MuscleGroup[]
  secondary: MuscleGroup[]
}

export interface WorkoutMuscleFocus extends MuscleFocus {
  intensity: Partial<Record<MuscleGroup, number>>
}

interface MuscleRule {
  pattern: RegExp
  primary: MuscleGroup[]
  secondary?: MuscleGroup[]
}

const MUSCLE_RULES: MuscleRule[] = [
  {
    pattern: /glute|donkey kick|hip thrust|bridge|clamshell|abduction|frog|fire hydrant/i,
    primary: ["glutes"],
    secondary: ["hamstrings", "core"],
  },
  {
    pattern: /deadlift|\brdl\b|good morning|hip hinge|swing|leg curl|nordic/i,
    primary: ["hamstrings", "glutes"],
    secondary: ["lower_back", "core"],
  },
  {
    pattern: /squat|lunge|step[- ]?up|leg press|leg extension|wall sit/i,
    primary: ["quads", "glutes"],
    secondary: ["hamstrings", "core", "calves"],
  },
  {
    pattern: /calf/i,
    primary: ["calves"],
    secondary: ["quads"],
  },
  {
    pattern: /push[- ]?up|bench press|chest press|chest fly|pec fly|dumbbell fly|\bchest\b|\bdips?\b/i,
    primary: ["chest", "arms"],
    secondary: ["shoulders", "core"],
  },
  {
    pattern: /\brows?\b|pull[- ]?up|pulldown|pullover|face pull|reverse fly|\blat\b|shrug/i,
    primary: ["upper_back", "arms"],
    secondary: ["shoulders", "core"],
  },
  {
    pattern: /shoulder press|overhead press|lateral raise|front raise|rear delt|upright row|arnold press|\bdelt\b/i,
    primary: ["shoulders"],
    secondary: ["arms", "upper_back"],
  },
  {
    pattern: /\b(bicep|tricep)\w*|hammer curl|skull crusher|pushdown|(?:dumbbell|barbell|arm) curl/i,
    primary: ["arms"],
    secondary: ["shoulders", "chest"],
  },
  {
    pattern: /leg circle/i,
    primary: ["glutes", "core"],
    secondary: ["quads", "hamstrings"],
  },
  {
    pattern: /plank|dead bug|crunch|sit[- ]?up|leg raise|hollow|bird dog|bicycle|russian twist|oblique|\bcore\b|flutter|scissor/i,
    primary: ["core"],
    secondary: ["lower_back", "shoulders"],
  },
  {
    pattern: /mountain climber/i,
    primary: ["core", "quads", "shoulders"],
    secondary: ["arms", "glutes", "calves"],
  },
  {
    pattern: /thruster/i,
    primary: ["quads", "glutes", "shoulders"],
    secondary: ["core", "arms", "calves"],
  },
  {
    pattern: /burpee/i,
    primary: ["quads", "chest", "shoulders", "core"],
    secondary: ["glutes", "arms", "calves"],
  },
  {
    pattern: /walk|run|jog|bike|cycle|swim|cardio|jump|skip|jack|hiit|elliptical|rowing machine/i,
    primary: ["quads", "calves"],
    secondary: ["glutes", "hamstrings", "core", "shoulders"],
  },
]

const CATEGORY_FALLBACK: Record<ExerciseCategory, MuscleFocus> = {
  lower_body: {
    primary: ["quads", "glutes", "hamstrings"],
    secondary: ["calves", "core"],
  },
  upper_body: {
    primary: ["chest", "upper_back", "shoulders", "arms"],
    secondary: ["core"],
  },
  core: {
    primary: ["core"],
    secondary: ["lower_back", "shoulders"],
  },
  cardio: {
    primary: ["quads", "calves"],
    secondary: ["glutes", "hamstrings", "core", "shoulders"],
  },
  pilates: {
    primary: ["core", "glutes"],
    secondary: ["quads", "hamstrings", "shoulders"],
  },
  full_body: {
    primary: ["quads", "glutes", "chest", "upper_back", "core"],
    secondary: ["shoulders", "arms", "hamstrings", "calves"],
  },
}

function sortedMuscles(groups: Set<MuscleGroup>): MuscleGroup[] {
  return MUSCLE_GROUPS.filter((group) => groups.has(group))
}

export function getExerciseMuscles(
  exercise: Pick<Exercise, "name" | "category">,
): MuscleFocus {
  const matches = MUSCLE_RULES.filter((rule) =>
    rule.pattern.test(exercise.name),
  )
  if (matches.length === 0) {
    const fallback = CATEGORY_FALLBACK[exercise.category]
    return {
      primary: [...fallback.primary],
      secondary: [...fallback.secondary],
    }
  }

  const primary = new Set<MuscleGroup>()
  const secondary = new Set<MuscleGroup>()
  for (const match of matches) {
    for (const group of match.primary) primary.add(group)
    for (const group of match.secondary ?? []) secondary.add(group)
  }
  for (const group of primary) secondary.delete(group)

  return {
    primary: sortedMuscles(primary),
    secondary: sortedMuscles(secondary),
  }
}

export function getWorkoutMuscleFocus(
  exercises: Array<Pick<Exercise, "name" | "category">>,
): WorkoutMuscleFocus {
  const primary = new Set<MuscleGroup>()
  const secondary = new Set<MuscleGroup>()

  for (const exercise of exercises) {
    const focus = getExerciseMuscles(exercise)
    for (const group of focus.primary) primary.add(group)
    for (const group of focus.secondary) secondary.add(group)
  }
  for (const group of primary) secondary.delete(group)

  const primaryGroups = sortedMuscles(primary)
  const secondaryGroups = sortedMuscles(secondary)
  const intensity: Partial<Record<MuscleGroup, number>> = {}
  for (const group of primaryGroups) intensity[group] = 1
  for (const group of secondaryGroups) intensity[group] = 0.55

  return {
    primary: primaryGroups,
    secondary: secondaryGroups,
    intensity,
  }
}

export function getDayMuscleFocus(day: WorkoutDayView): WorkoutMuscleFocus {
  return getWorkoutMuscleFocus(
    day.items.flatMap((item) => (item.exercise ? [item.exercise] : [])),
  )
}
