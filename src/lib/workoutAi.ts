import { ACTIVITY_LABELS, GOAL_LABELS } from "./nutrition"
import {
  EXERCISE_CATEGORIES,
  EXERCISE_EQUIPMENT_LABELS,
  EXERCISE_EQUIPMENTS,
  FOCUS_RULES,
  WORKOUT_FOCUS_LABELS,
  WORKOUT_FOCUSES,
} from "./workoutMeta"
import {
  AUTO_PICK_COUNTS,
  formatWorkoutRepsValue,
  parseWorkoutReps,
} from "./workoutPlan"
import type { AutoPickCount } from "./workoutPlan"
import type {
  ExerciseCategory,
  ExerciseEquipment,
  UserProfile,
  WorkoutFocusKey,
} from "./types"

export const WORKOUT_AI_DAY_OPTIONS = [2, 3, 4, 5] as const
export type WorkoutAiDays = (typeof WORKOUT_AI_DAY_OPTIONS)[number]

export const WORKOUT_AI_MINUTE_OPTIONS = [15, 20, 30, 45] as const
export type WorkoutAiMinutes = (typeof WORKOUT_AI_MINUTE_OPTIONS)[number]

export const WORKOUT_AI_MOVE_OPTIONS = AUTO_PICK_COUNTS

export const WORKOUT_AI_EXPERIENCES = ["new", "some", "confident"] as const
export type WorkoutAiExperience = (typeof WORKOUT_AI_EXPERIENCES)[number]

export const WORKOUT_AI_EXPERIENCE_LABELS: Record<
  WorkoutAiExperience,
  string
> = {
  new: "New",
  some: "Some",
  confident: "Confident",
}

export const WORKOUT_AI_EQUIPMENT_OPTIONS: ExerciseEquipment[] = [
  "dumbbell",
  "fabric_band",
  "long_pilates_band",
  "studio",
]

export interface WorkoutAiAnswers {
  goal: string
  daysPerWeek: WorkoutAiDays
  sessionMinutes: WorkoutAiMinutes
  movesPerSession: AutoPickCount
  equipment: ExerciseEquipment[]
  experience: WorkoutAiExperience
  avoid: string
  profileContext: boolean
  profile: UserProfile | null
}

export interface GeneratedWorkoutExercise {
  name: string
  category: ExerciseCategory
  equipment: ExerciseEquipment
  sets: number
  reps: string
  notes: string | null
}

export interface GeneratedWorkoutDay {
  day: string
  weekdayIndex: number
  focus_key: WorkoutFocusKey
  moves: string[]
}

export interface GeneratedWorkoutPlan {
  title: string
  rationale: string
  days: GeneratedWorkoutDay[]
  menu: GeneratedWorkoutExercise[]
}

export interface WorkoutPlanValidationResult {
  plan: GeneratedWorkoutPlan | null
  issues: string[]
}

const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
]

const EXPERIENCE_NOTES: Record<WorkoutAiExperience, string> = {
  new: "New to exercise: 2 sets per move, bodyweight or light equipment, 8-12 reps or 20-30 sec holds, gentle cardio 10-15 min.",
  some: "Some experience: 2-3 sets per move, 8-12 reps or 30-45 sec holds, cardio 15-20 min.",
  confident:
    "Confident: 3-4 sets per move, 6-12 reps or 40-60 sec holds, cardio 20-30 min.",
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function canonicalWeekday(value: unknown): number | null {
  const text = asString(value).toLowerCase()
  const index = WEEKDAY_NAMES.findIndex((day) => day.toLowerCase() === text)
  return index >= 0 ? index : null
}

function canonicalCategory(value: unknown): ExerciseCategory | null {
  const text = asString(value).toLowerCase()
  return (EXERCISE_CATEGORIES as string[]).includes(text)
    ? (text as ExerciseCategory)
    : null
}

function canonicalEquipment(value: unknown): ExerciseEquipment | null {
  const text = asString(value).toLowerCase()
  return (EXERCISE_EQUIPMENTS as string[]).includes(text)
    ? (text as ExerciseEquipment)
    : null
}

function canonicalFocus(value: unknown): WorkoutFocusKey | null {
  const text = asString(value).toLowerCase()
  return (WORKOUT_FOCUSES as string[]).includes(text)
    ? (text as WorkoutFocusKey)
    : null
}

function canonicalReps(value: unknown): string | null {
  if (typeof value !== "string") return null
  const text = value.trim()
  if (!text || text.length > 30) return null
  const parsed = parseWorkoutReps(text)
  if (parsed.kind === "custom") return null
  if (parsed.kind === "class") return "class"
  if (parsed.value == null) return null
  const match = text.match(/^\d+/)
  const number = match ? Number(match[0]) : Number.NaN
  if (!Number.isFinite(number) || number < parsed.min || number > parsed.max) {
    return null
  }
  return formatWorkoutRepsValue(parsed.kind, number)
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase()
}

function focusCategoriesText(focus: Exclude<WorkoutFocusKey, "rest">): string {
  const categories = FOCUS_RULES[focus].categories
  return categories.length >= EXERCISE_CATEGORIES.length
    ? "any category"
    : categories.join(" or ")
}

function equipmentListWithBodyweight(
  equipment: ExerciseEquipment[],
): ExerciseEquipment[] {
  const ordered: ExerciseEquipment[] = ["bodyweight"]
  for (const item of equipment) {
    if (!ordered.includes(item)) ordered.push(item)
  }
  return ordered
}

export function buildWorkoutPlanPrompt(
  answers: WorkoutAiAnswers,
  issues?: string[],
): string {
  const goal = answers.goal.trim()
  const avoid = answers.avoid.trim() || "none provided"
  const equipment = equipmentListWithBodyweight(answers.equipment)
  const equipmentText = equipment
    .map((id) => `${id} (${EXERCISE_EQUIPMENT_LABELS[id]})`)
    .join(", ")
  const ruleLines = WORKOUT_FOCUSES.filter((focus) => focus !== "rest")
    .map(
      (focus) =>
        `- ${focus} (${WORKOUT_FOCUS_LABELS[focus]}): move categories ${focusCategoriesText(focus)}`,
    )
    .join("\n")

  const profile = answers.profile
  const profileLines =
    answers.profileContext && profile
      ? `\nOptional profile context (light context ONLY - the goal above is the main driver):
- Height: ${profile.height_cm} cm
- Weight: ${profile.weight_kg} kg
- Activity level: ${profile.activity_level} (${ACTIVITY_LABELS[profile.activity_level]})
- Profile goal (context only): ${profile.goal} (${GOAL_LABELS[profile.goal]})
Use this only as gentle context. Do not infer BMI, body fat, calories, or any medical condition from these numbers. Do not change a plan strictly because of height or weight. Never mention these numbers or comment on body shape in the title, rationale, or notes.\n`
      : ""

  const repair =
    issues && issues.length > 0
      ? `\n\nYour previous answer was rejected for these reasons. Fix every one and return the complete JSON again:
${issues
  .slice(0, 7)
  .map((issue) => `- ${issue}`)
  .join("\n")}\n`
      : ""

  return `You are a practical, encouraging workout planner for MealKit, a habit-building app. Build one realistic week of workouts and a reusable move menu from the user's answers.

User's goal (primary - follow this over everything else): ${goal}

Plan parameters:
- Training days per week: exactly ${answers.daysPerWeek}
- Minutes per session: about ${answers.sessionMinutes} minutes total, including a brief warm-up and rests
- Moves per session: exactly ${answers.movesPerSession} moves on every training day
- Experience: ${answers.experience} - ${EXPERIENCE_NOTES[answers.experience]}
- Available equipment: ${equipmentText}
- Moves or areas to avoid / work around: ${avoid}
${profileLines}
Rules:
1. Build exactly 7 days, Monday through Sunday. Use exactly ${answers.daysPerWeek} training days and ${7 - answers.daysPerWeek} rest days. Spread out rest days; avoid repeating the same heavy focus on back-to-back days.
2. Each rest day must be {"day":"...","focus_key":"rest","moves":[]}.
3. Each training day picks one focus_key from: lower_body, upper_body, core, cardio, pilates, full_body, cardio_core. Allowed move categories for each focus:
${ruleLines}
4. Create a menu of distinct moves, between 8 and 24 moves, enough to cover every training day. Use only categories above and only the available equipment. Use short, plain exercise names (for example "Goblet Squats", "Plank", "Brisk Walk"). Every training day's "moves" list must contain exactly ${answers.movesPerSession} names copied exactly from your menu. No duplicates within one day, and every move must match that day's allowed categories. You may reuse moves on different days.
5. Respect the avoid / work-around note and keep the plan safe and realistic for the person's experience. Choose starting sets and reps from their goal and experience, NOT from height or weight:
- Strength, muscle building or toning: favor 8-12 reps.
- Weight loss, stamina or endurance: favor 12-15 reps, 30-45 sec holds or 15-20 min cardio.
- Mobility, posture, pilates, core or general health: favor 10-12 reps, 20-30 sec holds or 12-15 min time blocks.
- If the goal names something specific (for example a 5K or stronger knees), prioritize that safely.
6. Menu fields:
- sets: whole number from 1 to 5
- reps: exactly one of these formats: "10" (reps), "12/side" (reps each side), "30 sec" (hold seconds), "15 min" (time minutes), or "class" (studio class only)
- notes: optional one short form cue, or ""
7. Do not give medical advice, diagnose anything, promise a medical result, or invent branded equipment. If the goal mentions pain or injury, stay gentle and avoid aggravating moves.
8. Title is short (under 60 characters). Rationale is 1-2 warm, plain sentences explaining how the week fits the goal and experience without mentioning body size, BMI, body fat, calories, or medical conditions.

Return JSON only in exactly this shape:
{"title":"...","rationale":"...","days":[{"day":"Monday","focus_key":"lower_body","moves":["Move name"]},{"day":"Tuesday","focus_key":"rest","moves":[]}],"menu":[{"name":"Move name","category":"lower_body","equipment":"bodyweight","sets":3,"reps":"10","notes":""}]}
The "days" array must contain all 7 days, Monday through Sunday exactly once.${repair}`
}

export function validateGeneratedWorkoutPlan(
  raw: unknown,
  answers: WorkoutAiAnswers,
): WorkoutPlanValidationResult {
  const issues: string[] = []
  const source = asRecord(raw)
  if (!source) {
    return { plan: null, issues: ["The response was not a JSON object."] }
  }

  const title = asString(source.title).slice(0, 80)
  if (!title) issues.push("Include a short plan title.")
  const rationale = asString(source.rationale).slice(0, 420)
  if (!rationale) issues.push("Include a short rationale for the plan.")

  const allowedEquipment = new Set<ExerciseEquipment>(
    equipmentListWithBodyweight(answers.equipment),
  )
  const rawMenu = Array.isArray(source.menu) ? source.menu : []
  if (rawMenu.length < 4) issues.push("Include a menu of at least 4 moves.")
  if (rawMenu.length > 24) issues.push("Keep the menu to 24 moves or fewer.")

  const menu: GeneratedWorkoutExercise[] = []
  const menuByName = new Map<string, GeneratedWorkoutExercise>()
  for (const entry of rawMenu) {
    const item = asRecord(entry)
    if (!item) {
      issues.push("Every menu move must be an object.")
      continue
    }
    const name = asString(item.name).replace(/\s+/g, " ").slice(0, 80)
    if (!name) {
      issues.push("Every menu move needs a name.")
      continue
    }
    const key = normalizeKey(name)
    if (menuByName.has(key)) {
      issues.push(`Menu move "${name}" appears more than once.`)
      continue
    }
    const category = canonicalCategory(item.category)
    if (!category) {
      issues.push(`"${name}" has an invalid category.`)
      continue
    }
    const equipment = canonicalEquipment(item.equipment)
    if (!equipment || !allowedEquipment.has(equipment)) {
      issues.push(`"${name}" uses equipment that is not available.`)
      continue
    }
    const sets = Number(item.sets)
    if (!Number.isInteger(sets) || sets < 1 || sets > 5) {
      issues.push(`"${name}" needs sets as a whole number from 1 to 5.`)
      continue
    }
    const reps = canonicalReps(item.reps)
    if (!reps) {
      issues.push(
        `"${name}" needs reps formatted like "10", "12/side", "30 sec", "15 min" or "class".`,
      )
      continue
    }
    const notes = asString(item.notes).slice(0, 160) || null
    const exercise: GeneratedWorkoutExercise = {
      name,
      category,
      equipment,
      sets,
      reps,
      notes,
    }
    menu.push(exercise)
    menuByName.set(key, exercise)
  }

  const rawDays = Array.isArray(source.days) ? source.days : []
  if (rawDays.length !== 7) {
    issues.push("Include exactly 7 days, Monday through Sunday.")
  }

  const dayByIndex = new Map<number, GeneratedWorkoutDay>()
  let trainingDayCount = 0
  const checkedFocusAvailability = new Set<WorkoutFocusKey>()

  for (const entry of rawDays) {
    const item = asRecord(entry)
    if (!item) {
      issues.push("Every day must be an object.")
      continue
    }
    const weekdayIndex = canonicalWeekday(item.day)
    if (weekdayIndex == null) {
      issues.push("Use full weekday names Monday through Sunday.")
      continue
    }
    if (dayByIndex.has(weekdayIndex)) {
      issues.push(`List ${WEEKDAY_NAMES[weekdayIndex]} only once.`)
      continue
    }
    const focus = canonicalFocus(item.focus_key)
    if (!focus || !WORKOUT_FOCUSES.includes(focus)) {
      issues.push(`${WEEKDAY_NAMES[weekdayIndex]} has an invalid focus_key.`)
      continue
    }
    const rawMoves = Array.isArray(item.moves) ? item.moves : []
    if (focus === "rest") {
      if (rawMoves.length > 0) {
        issues.push(`${WEEKDAY_NAMES[weekdayIndex]} is a rest day and needs no moves.`)
      }
      dayByIndex.set(weekdayIndex, {
        day: WEEKDAY_NAMES[weekdayIndex],
        weekdayIndex,
        focus_key: "rest",
        moves: [],
      })
      continue
    }

    trainingDayCount += 1
    const allowedCategories = FOCUS_RULES[focus].categories
    const moves: string[] = []
    const seenMoves = new Set<string>()
    for (const rawMove of rawMoves) {
      const moveName = asString(rawMove)
      const exercise = menuByName.get(normalizeKey(moveName))
      if (!exercise) {
        issues.push(
          `${WEEKDAY_NAMES[weekdayIndex]} uses "${moveName || "(blank)"}" which is not in the menu.`,
        )
        continue
      }
      const key = normalizeKey(exercise.name)
      if (seenMoves.has(key)) {
        issues.push(
          `${WEEKDAY_NAMES[weekdayIndex]} repeats "${exercise.name}".`,
        )
        continue
      }
      seenMoves.add(key)
      if (!allowedCategories.includes(exercise.category)) {
        issues.push(
          `"${exercise.name}" does not fit ${WORKOUT_FOCUS_LABELS[focus]}.`,
        )
        continue
      }
      moves.push(exercise.name)
    }
    if (moves.length !== answers.movesPerSession) {
      issues.push(
        `${WEEKDAY_NAMES[weekdayIndex]} needs exactly ${answers.movesPerSession} moves.`,
      )
    }
    if (!checkedFocusAvailability.has(focus)) {
      checkedFocusAvailability.add(focus)
      const eligible = menu.filter((exercise) =>
        allowedCategories.includes(exercise.category),
      ).length
      if (eligible < answers.movesPerSession) {
        issues.push(
          `Add at least ${answers.movesPerSession} menu moves for ${WORKOUT_FOCUS_LABELS[focus]}.`,
        )
      }
    }
    dayByIndex.set(weekdayIndex, {
      day: WEEKDAY_NAMES[weekdayIndex],
      weekdayIndex,
      focus_key: focus,
      moves,
    })
  }

  if (dayByIndex.size !== 7) {
    issues.push("Include all 7 weekdays, Monday through Sunday.")
  }
  if (trainingDayCount !== answers.daysPerWeek) {
    issues.push(
      `Use exactly ${answers.daysPerWeek} training days and ${7 - answers.daysPerWeek} rest days.`,
    )
  }

  if (issues.length > 0) {
    return { plan: null, issues }
  }

  const days = Array.from({ length: 7 }, (_, index) => dayByIndex.get(index)!)
  return {
    plan: { title, rationale, days, menu },
    issues,
  }
}
