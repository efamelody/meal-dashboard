import { FOCUS_RULES, WORKOUT_FOCUS_LABELS } from "./workoutMeta"
import type {
  Activity,
  Exercise,
  ExerciseCategory,
  ExerciseEquipment,
  Feel,
  ISODate,
  WorkoutFocusKey,
  WorkoutItemView,
} from "./types"

export const FRESH_DAYS = 14
export const AUTO_PICK_COUNTS = [4, 6, 8] as const
export type AutoPickCount = (typeof AUTO_PICK_COUNTS)[number]
export const DEFAULT_AUTO_PICK_COUNT: AutoPickCount = 4
export const PUSH_MORE_STEP = 2

export type WorkoutRepsKind =
  | "reps"
  | "reps_per_side"
  | "seconds"
  | "minutes"
  | "class"
  | "custom"

export interface WorkoutRepsInfo {
  kind: WorkoutRepsKind
  value: number | null
  step: number
  min: number
  max: number
  unitLabel: string
}

const REPS_KIND_FORMATS: Record<
  Exclude<WorkoutRepsKind, "custom">,
  (value: number) => string
> = {
  reps: (value) => String(value),
  reps_per_side: (value) => `${value}/side`,
  seconds: (value) => `${value} sec`,
  minutes: (value) => `${value} min`,
  class: () => "class",
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function parseWorkoutReps(raw: string): WorkoutRepsInfo {
  const text = raw.trim()
  const classMatch = /^(?:per\s+)?class$/i.test(text)
  if (classMatch) {
    return {
      kind: "class",
      value: null,
      step: 0,
      min: 0,
      max: 0,
      unitLabel: "per class",
    }
  }

  const sideMatch = text.match(
    /^(\d+)\s*(?:\/\s*side|\s+(?:each|per)\s+side)$/i,
  )
  if (sideMatch) {
    const value = clampNumber(Number(sideMatch[1]), 1, 100)
    return {
      kind: "reps_per_side",
      value,
      step: 1,
      min: 1,
      max: 100,
      unitLabel: "reps / side",
    }
  }

  const secondsMatch = text.match(/^(\d+)\s*(?:sec|secs|seconds?)$/i)
  if (secondsMatch) {
    const value = clampNumber(Number(secondsMatch[1]), 5, 600)
    return {
      kind: "seconds",
      value,
      step: 5,
      min: 5,
      max: 600,
      unitLabel: "sec",
    }
  }

  const minutesMatch = text.match(/^(\d+)\s*(?:min|mins|minutes?)$/i)
  if (minutesMatch) {
    const value = clampNumber(Number(minutesMatch[1]), 1, 180)
    return {
      kind: "minutes",
      value,
      step: 1,
      min: 1,
      max: 180,
      unitLabel: "min",
    }
  }

  const repsMatch = text.match(/^(\d+)$/)
  if (repsMatch) {
    const value = clampNumber(Number(repsMatch[1]), 1, 100)
    return {
      kind: "reps",
      value,
      step: 1,
      min: 1,
      max: 100,
      unitLabel: "reps",
    }
  }

  return {
    kind: "custom",
    value: null,
    step: 0,
    min: 0,
    max: 0,
    unitLabel: "",
  }
}

export function formatWorkoutRepsValue(
  kind: Exclude<WorkoutRepsKind, "custom">,
  value: number,
): string {
  return REPS_KIND_FORMATS[kind](Math.round(value))
}

export function stepWorkoutReps(raw: string, direction: -1 | 1): string | null {
  const parsed = parseWorkoutReps(raw)
  if (parsed.value == null || parsed.kind === "custom") return null
  const kind = parsed.kind
  if (kind === "class") return null
  const next = clampNumber(
    parsed.value + direction * parsed.step,
    parsed.min,
    parsed.max,
  )
  if (next === parsed.value) return null
  return formatWorkoutRepsValue(kind, next)
}

function dayNumber(date: ISODate): number {
  const [y, m, d] = date.split("-").map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

function isFresh(last: ISODate | undefined, sessionDate: ISODate): boolean {
  if (!last) return true
  return dayNumber(sessionDate) - dayNumber(last) >= FRESH_DAYS
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}

/** Fresh moves first (shuffled); recently used ones after, stalest first. */
function orderPool(
  pool: Exercise[],
  usage: Record<string, ISODate>,
  sessionDate: ISODate,
  rng: () => number,
): Exercise[] {
  const fresh: Exercise[] = []
  const stale: Exercise[] = []
  for (const exercise of pool) {
    if (isFresh(usage[exercise.id], sessionDate)) fresh.push(exercise)
    else stale.push(exercise)
  }
  stale.sort(
    (a, b) =>
      (usage[a.id] ?? "").localeCompare(usage[b.id] ?? "") ||
      a.name.localeCompare(b.name),
  )
  return [...shuffle(fresh, rng), ...stale]
}

export interface AutoPickOptions {
  menu: Exercise[]
  focusKey: WorkoutFocusKey
  usage: Record<string, ISODate>
  excludeIds?: Iterable<string>
  count?: number
  rng?: () => number
  sessionDate: ISODate
}

export function autoPickExercises({
  menu,
  focusKey,
  usage,
  excludeIds,
  count = DEFAULT_AUTO_PICK_COUNT,
  rng = Math.random,
  sessionDate,
}: AutoPickOptions): Exercise[] {
  const rule = FOCUS_RULES[focusKey]
  if (!rule || rule.categories.length === 0 || count <= 0) return []

  const excluded = new Set(excludeIds ?? [])
  const pools = new Map<ExerciseCategory, Exercise[]>()
  for (const category of rule.categories) {
    const items = menu.filter(
      (exercise) =>
        exercise.category === category && !excluded.has(exercise.id),
    )
    pools.set(category, orderPool(items, usage, sessionDate, rng))
  }

  const picked: Exercise[] = []
  const taken = new Set<string>()
  const takeFrom = (category: ExerciseCategory, limit: number) => {
    const pool = pools.get(category) ?? []
    for (const exercise of pool) {
      if (picked.length >= limit) return
      if (taken.has(exercise.id)) continue
      taken.add(exercise.id)
      picked.push(exercise)
    }
  }

  if (rule.mode === "balanced") {
    while (picked.length < count) {
      const before = picked.length
      for (const category of rule.categories) {
        takeFrom(category, picked.length + 1)
      }
      if (picked.length === before) break
    }
  } else {
    for (const category of rule.categories) {
      takeFrom(category, count)
      if (picked.length >= count) break
    }
  }

  return picked
}

export interface SwapOptions {
  menu: Exercise[]
  current: Exercise | null
  focusKey: WorkoutFocusKey
  usage: Record<string, ISODate>
  excludeIds?: Iterable<string>
  sessionDate: ISODate
  rng?: () => number
}

/** Swap one move for another from the menu, same category first. */
export function pickSwapExercise({
  menu,
  current,
  focusKey,
  usage,
  excludeIds,
  sessionDate,
  rng = Math.random,
}: SwapOptions): Exercise | null {
  const rule = FOCUS_RULES[focusKey]
  if (!rule || rule.categories.length === 0) return null

  const excluded = new Set(excludeIds ?? [])
  if (current) excluded.add(current.id)

  const categories: ExerciseCategory[] = []
  if (current && rule.categories.includes(current.category)) {
    categories.push(current.category)
  }
  for (const category of rule.categories) {
    if (!categories.includes(category)) categories.push(category)
  }

  const eligible = menu.filter(
    (exercise) =>
      rule.categories.includes(exercise.category) && !excluded.has(exercise.id),
  )

  for (const category of categories) {
    const pool = eligible.filter((exercise) => exercise.category === category)
    if (pool.length === 0) continue
    const ordered = orderPool(pool, usage, sessionDate, rng)
    if (ordered[0]) return ordered[0]
  }

  return null
}

export type AdjustmentKind = "low_energy" | "short_15" | "sore_legs"

export const ADJUSTMENT_KINDS: AdjustmentKind[] = [
  "low_energy",
  "short_15",
  "sore_legs",
]

export const ADJUSTMENT_LABELS: Record<AdjustmentKind, string> = {
  low_energy: "Low energy",
  short_15: "Only 15 mins",
  sore_legs: "Sore legs",
}

export interface AdjustmentInput {
  kind: AdjustmentKind
  focusKey: WorkoutFocusKey
  items: WorkoutItemView[]
  menu: Exercise[]
  usage: Record<string, ISODate>
  sessionDate: ISODate
  durationMin: number
  rng?: () => number
}

export interface AdjustmentResult {
  kind: AdjustmentKind
  /** New absolute sets for items that stay in the session. */
  updates: Array<{ itemId: string; sets: number }>
  removedIds: string[]
  added: Array<{ exercise: Exercise; sets: number; reps: string }>
  durationMin: number
  message: string
  changed: boolean
}

const GENTLE_EQUIPMENT_ORDER: ExerciseEquipment[] = [
  "bodyweight",
  "fabric_band",
  "long_pilates_band",
  "studio",
  "dumbbell",
]

function gentleAlternatives(
  menu: Exercise[],
  excludedIds: Set<string>,
  usage: Record<string, ISODate>,
  sessionDate: ISODate,
  rng: () => number,
): Exercise[] {
  const candidates = menu.filter(
    (exercise) =>
      (exercise.category === "core" || exercise.category === "pilates") &&
      !excludedIds.has(exercise.id),
  )
  const ordered: Exercise[] = []
  for (const equipment of GENTLE_EQUIPMENT_ORDER) {
    const tier = candidates.filter(
      (exercise) => exercise.equipment === equipment,
    )
    ordered.push(...orderPool(tier, usage, sessionDate, rng))
  }
  return ordered
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`
}

export function planAdjustment(input: AdjustmentInput): AdjustmentResult {
  const ordered = [...input.items].sort((a, b) => a.position - b.position)
  const base = {
    kind: input.kind,
    updates: [] as AdjustmentResult["updates"],
    removedIds: [] as string[],
    added: [] as AdjustmentResult["added"],
    durationMin: input.durationMin,
    message: "",
    changed: false,
  }

  if (input.kind === "low_energy") {
    const kept = ordered.slice(0, 3)
    const dropped = ordered.slice(3)
    const updates = kept
      .filter((item) => item.sets > 1)
      .map((item) => ({ itemId: item.id, sets: item.sets - 1 }))
    const changed = dropped.length > 0 || updates.length > 0
    const bits: string[] = []
    if (dropped.length > 0) bits.push(plural(kept.length, "move"))
    if (updates.length > 0) bits.push("one set less each")
    return {
      ...base,
      updates,
      removedIds: dropped.map((item) => item.id),
      changed,
      message: changed
        ? `Low-energy version: ${bits.join(", ")}.`
        : "Already as light as it gets — nothing to trim.",
    }
  }

  if (input.kind === "short_15") {
    const kept = ordered.slice(0, 2)
    const dropped = ordered.slice(2)
    const updates = kept
      .filter((item) => item.sets > 2)
      .map((item) => ({ itemId: item.id, sets: 2 }))
    const durationMin = 15
    const changed =
      dropped.length > 0 ||
      updates.length > 0 ||
      input.durationMin !== durationMin
    const bits: string[] = []
    if (dropped.length > 0) bits.push(plural(kept.length, "move"))
    if (updates.length > 0) bits.push("max 2 sets each")
    if (input.durationMin !== durationMin) bits.push("15 min")
    return {
      ...base,
      updates,
      removedIds: dropped.map((item) => item.id),
      durationMin,
      changed,
      message: changed
        ? `Express session: ${bits.join(", ")}.`
        : "Already a 15-minute express — nothing to trim.",
    }
  }

  const lower = ordered.filter(
    (item) => item.exercise?.category === "lower_body",
  )
  if (lower.length === 0) {
    return {
      ...base,
      message: "No lower-body moves in this session to swap out.",
    }
  }

  const excludedIds = new Set(ordered.map((item) => item.exercise_id))
  const alternatives = gentleAlternatives(
    input.menu,
    excludedIds,
    input.usage,
    input.sessionDate,
    input.rng ?? Math.random,
  )
  const added = alternatives.slice(0, lower.length).map((exercise) => ({
    exercise,
    sets: exercise.default_sets,
    reps: exercise.default_reps,
  }))
  const dropped = lower.length - added.length
  let message: string
  if (added.length === 0) {
    message =
      "Sore legs: leg moves removed. Add core or pilates moves to your menu for gentle swaps."
  } else if (dropped > 0) {
    message = `Sore legs: swapped ${plural(added.length, "leg move")} for core or pilates and dropped ${dropped}.`
  } else {
    message = `Sore legs: swapped ${plural(added.length, "leg move")} for core or pilates.`
  }

  return {
    ...base,
    removedIds: lower.map((item) => item.id),
    added,
    changed: true,
    message,
  }
}

export function formatWeightKg(weightKg: number): string {
  return String(Math.round(weightKg * 100) / 100)
}

export function formatWorkoutItemSummary(
  item: Pick<WorkoutItemView, "sets" | "reps" | "weight_kg" | "exercise">,
): string {
  const name = item.exercise?.name ?? "Exercise"
  const reps = item.reps.trim()
  const volume = reps ? `${item.sets}×${reps}` : `${item.sets} sets`
  const weight =
    item.weight_kg != null && item.weight_kg > 0
      ? ` @ ${formatWeightKg(item.weight_kg)} kg`
      : ""
  return `${name} ${volume}${weight}`
}

export function describeWorkoutItems(items: WorkoutItemView[]): string | null {
  const ordered = [...items].sort((a, b) => a.position - b.position)
  if (ordered.length === 0) return null
  return ordered.map(formatWorkoutItemSummary).join(" · ")
}

export interface WorkoutActivityDraftInput {
  date: ISODate
  focusKey: WorkoutFocusKey
  items: WorkoutItemView[]
  durationMin: number
  feel: Feel | null
  notes: string | null
}

/** Map a finished session onto the `activities` row that bridges it to the journal. */
export function buildWorkoutActivityDraft({
  date,
  focusKey,
  items,
  durationMin,
  feel,
  notes,
}: WorkoutActivityDraftInput): Omit<Activity, "id" | "user_id"> {
  const trimmedNotes = notes?.trim() ?? ""
  return {
    date,
    activity_type:
      focusKey === "cardio" || focusKey === "cardio_core"
        ? "cardio"
        : focusKey === "rest"
          ? "other"
          : "strength",
    duration_min: Math.max(1, Math.round(durationMin)),
    status: "completed",
    scheduled_time: null,
    notes: trimmedNotes || null,
    name: WORKOUT_FOCUS_LABELS[focusKey],
    distance_km: null,
    intensity: null,
    details: describeWorkoutItems(items),
    feel: feel ?? null,
    shared_at: null,
  }
}
