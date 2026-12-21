import { useCallback, useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  Check,
  Clock,
  Dumbbell,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react"
import { useAuth } from "../../context/AuthContext"
import { useToast } from "../../components/Toast"
import { FEEL_META } from "../../lib/activityMeta"
import { PageContainer, PageHeader } from "../../components/PageHeader"
import WeekNavigator from "../../components/WeekNavigator"
import { Badge, Button, Card, CardSkeleton, ErrorState } from "../../components/ui"
import FocusPickerModal from "../../components/workout/FocusPickerModal"
import ExercisePickerModal from "../../components/workout/ExercisePickerModal"
import ExerciseLibraryModal from "../../components/workout/ExerciseLibraryModal"
import WorkoutAiModal from "../../components/workout/WorkoutAiModal"
import AutoPickControl from "../../components/workout/AutoPickControl"
import RepsStepper from "../../components/workout/RepsStepper"
import MuscleFocusCard from "../../components/workout/MuscleFocusCard"
import ExerciseMuscleModal from "../../components/workout/ExerciseMuscleModal"
import {
  addExercise,
  addSessionExercise,
  addStarterExercises,
  applyWorkoutAdjustment,
  deleteExercise,
  ensureWorkoutSession,
  getExercises,
  getUserProfile,
  getWorkoutWeek,
  removeSessionItem,
  replaceSessionItem,
  replaceSessionExercises,
  updateExercise,
  updateSessionItem,
  updateWorkoutSplitDay,
} from "../../lib/db"
import type { AppliedWorkoutPlanSummary, ExerciseInput } from "../../lib/db"
import {
  ADJUSTMENT_KINDS,
  ADJUSTMENT_LABELS,
  autoPickExercises,
  DEFAULT_AUTO_PICK_COUNT,
  formatWeightKg,
  parseWorkoutReps,
  PUSH_MORE_STEP,
  pickSwapExercise,
  planAdjustment,
} from "../../lib/workoutPlan"
import type { AdjustmentKind, AutoPickCount } from "../../lib/workoutPlan"
import {
  EXERCISE_EQUIPMENT_LABELS,
  WORKOUT_FOCUS_ICONS,
  WORKOUT_FOCUS_LABELS,
  WORKOUT_FOCUS_SHORT_LABELS,
  WORKOUT_FOCUS_TONES,
  summarizeEquipment,
} from "../../lib/workoutMeta"
import { buildDemoWorkoutWeek, demoExercises } from "../../lib/demo"
import { parseISODate, startOfWeek } from "../../lib/dates"
import type {
  Exercise,
  ISODate,
  UserProfile,
  WorkoutDayView,
  WorkoutFocusKey,
  WorkoutItemView,
  WorkoutWeek,
} from "../../lib/types"

function weekdayName(date: ISODate): string {
  return parseISODate(date).toLocaleDateString(undefined, { weekday: "long" })
}

function shortWeekday(date: ISODate): string {
  return parseISODate(date).toLocaleDateString(undefined, { weekday: "short" })
}

function shortDateLabel(date: ISODate): string {
  return parseISODate(date).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  })
}

function weekdayIndex(date: ISODate): number {
  return (parseISODate(date).getDay() + 6) % 7
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function itemLine(item: WorkoutItemView): string {
  const weight =
    item.weight_kg != null && item.weight_kg > 0
      ? ` @ ${formatWeightKg(item.weight_kg)} kg`
      : ""
  const equipment = item.exercise
    ? ` · ${EXERCISE_EQUIPMENT_LABELS[item.exercise.equipment]}`
    : ""
  return `${item.sets} × ${item.reps}${weight}${equipment}`
}

function patchItemReps(
  week: WorkoutWeek | null,
  itemId: string,
  reps: string,
): WorkoutWeek | null {
  if (!week) return week
  let matched = false
  const days = week.days.map((day) => {
    if (!day.items.some((item) => item.id === itemId)) return day
    matched = true
    return {
      ...day,
      items: day.items.map((item) =>
        item.id === itemId ? { ...item, reps } : item,
      ),
    }
  })
  return matched ? { ...week, days } : week
}

const ITEM_REPS_DEBOUNCE_MS = 500

function orderedItems(day: WorkoutDayView): WorkoutItemView[] {
  return [...day.items].sort((a, b) => a.position - b.position)
}

interface DayCardProps {
  day: WorkoutDayView
  today: ISODate
  busy: string | null
  onFocus: (day: WorkoutDayView) => void
  onAutoPick: (day: WorkoutDayView, count: AutoPickCount) => void
  onPushMore: (day: WorkoutDayView) => void
  onPick: (day: WorkoutDayView) => void
  onSwap: (day: WorkoutDayView, item: WorkoutItemView) => void
  onRemove: (day: WorkoutDayView, item: WorkoutItemView) => void
  onReps: (item: WorkoutItemView, reps: string) => void
  onRepsBlur: (item: WorkoutItemView) => void
  onAdjust: (day: WorkoutDayView, kind: AdjustmentKind) => void
  onShowMuscles: (exercise: Exercise) => void
}

function DayCard({
  day,
  today,
  busy,
  onFocus,
  onAutoPick,
  onPushMore,
  onPick,
  onSwap,
  onRemove,
  onReps,
  onRepsBlur,
  onAdjust,
  onShowMuscles,
}: DayCardProps) {
  const [pickCount, setPickCount] = useState<AutoPickCount>(
    DEFAULT_AUTO_PICK_COUNT,
  )
  const status = day.session?.status ?? null
  const isCompleted = status === "completed"
  const isSkipped = status === "skipped"
  const isToday = day.date === today
  const dayBusy = busy !== null && busy.startsWith(`${day.date}:`)
  const canEditFocus = !isCompleted && !isSkipped
  const focus = day.focus_key
  const FocusIcon = WORKOUT_FOCUS_ICONS[focus]
  const items = orderedItems(day)
  const weekday = weekdayName(day.date)
  const durationMin = day.session?.duration_min ?? 30
  const equipment = summarizeEquipment(
    items.flatMap((item) => (item.exercise ? [item.exercise] : [])),
  )

  const focusCaption = canEditFocus
    ? "Change focus"
    : isCompleted
      ? "Completed focus"
      : "Skipped this week"

  return (
    <div
      className={`flex flex-col rounded-2xl border bg-card p-4 shadow-sm shadow-black/[0.02] lg:p-5 ${
        isToday ? "border-primary/45 ring-1 ring-primary/15" : "border-border"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
            {weekday}
            {isToday && <Badge tone="sage">Today</Badge>}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {shortDateLabel(day.date)}
          </p>
        </div>
        <div className="shrink-0">
          {isCompleted && (
            <Badge tone="sage">
              <Check size={11} />
              Done
            </Badge>
          )}
          {isSkipped && <Badge tone="neutral">Skipped</Badge>}
        </div>
      </div>

      <button
        type="button"
        onClick={() => onFocus(day)}
        disabled={!canEditFocus || dayBusy}
        title={
          canEditFocus
            ? `Change what ${weekday}s are for`
            : `${weekday} keeps the focus it was recorded with`
        }
        className={`mt-3 flex w-full items-center gap-2.5 rounded-xl border border-border bg-background px-2.5 py-2 text-left transition-colors ${
          canEditFocus && !dayBusy
            ? "hover:border-ring hover:bg-muted/60"
            : "cursor-default"
        } disabled:opacity-80`}
      >
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${WORKOUT_FOCUS_TONES[focus]}`}
        >
          <FocusIcon size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">
            {WORKOUT_FOCUS_LABELS[focus]}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {focusCaption}
          </span>
        </span>
        {canEditFocus && (
          <Pencil size={12} className="shrink-0 text-muted-foreground" />
        )}
      </button>

      {isCompleted && day.session ? (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Clock size={12} />
              {durationMin} min
            </span>
            {day.session.feel && (
              <span>
                · {FEEL_META[day.session.feel].emoji}{" "}
                {FEEL_META[day.session.feel].label}
              </span>
            )}
            {items.length > 0 && <span>· {items.length} moves</span>}
          </div>
          {items.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-2 rounded-xl border border-border bg-background px-2.5 py-2"
                >
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sage text-secondary-foreground">
                    <Check size={10} />
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.exercise) onShowMuscles(item.exercise)
                    }}
                    disabled={!item.exercise}
                    aria-haspopup="dialog"
                    title={item.exercise ? "View muscles worked" : undefined}
                    className={`min-w-0 flex-1 text-left text-foreground transition-colors ${
                      item.exercise ? "hover:text-primary" : ""
                    }`}
                  >
                    <span className="block break-words text-[13px] font-medium">
                      {item.exercise?.name ?? "Move no longer in menu"}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {itemLine(item)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {day.session.notes && (
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              “{day.session.notes}”
            </p>
          )}
        </>
      ) : isSkipped ? (
        <div className="mt-3 flex flex-1 flex-col justify-center rounded-xl border border-dashed border-border bg-background/60 px-3 py-4">
          <p className="text-sm font-medium text-foreground">
            Skipped this week
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Your split still follows {weekday}s. Next week starts fresh.
          </p>
        </div>
      ) : day.is_rest_day ? (
        <div className="mt-3 flex flex-1 flex-col justify-center rounded-xl border border-dashed border-border bg-background/60 px-3 py-4">
          <p className="text-sm font-medium text-foreground">
            Rest &amp; Recover
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Recovery is part of the plan. Stretch, hydrate, or keep it light.
          </p>
          <Link
            to={`/activity?tab=quick&category=cardio&name=Walk&duration=15&date=${day.date}`}
            className="mt-2 inline-flex items-center gap-1 self-start text-xs font-medium text-primary hover:underline"
          >
            Log a light walk
            <ArrowRight size={12} />
          </Link>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-3 flex flex-1 flex-col justify-center rounded-xl border border-dashed border-border bg-background/60 px-3 py-4">
          <p className="text-sm font-medium text-foreground">
            No moves picked yet
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Auto-pick 4, 6 or 8 moves from your menu, or choose them yourself.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <AutoPickControl
              count={pickCount}
              onCountChange={setPickCount}
              onAutoPick={() => onAutoPick(day, pickCount)}
              loading={busy === `${day.date}:auto`}
              disabled={dayBusy && busy !== `${day.date}:auto`}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPick(day)}
              disabled={dayBusy}
            >
              <Plus size={14} />
              Pick from menu
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-1.5">
            {items.map((item) => {
              const name = item.exercise?.name ?? "Move no longer in menu"
              const swapping = busy === `${day.date}:swap:${item.id}`
              const unitLabel = parseWorkoutReps(item.reps).unitLabel
              return (
                <li
                  key={item.id}
                  onClick={(event) => {
                    if (!item.exercise) return
                    if ((event.target as HTMLElement).closest("button, input")) {
                      return
                    }
                    onShowMuscles(item.exercise)
                  }}
                  className={`rounded-xl border border-border bg-background px-2.5 py-2 ${
                    item.exercise ? "cursor-pointer" : ""
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.exercise) onShowMuscles(item.exercise)
                      }}
                      disabled={!item.exercise}
                      aria-haspopup="dialog"
                      title={item.exercise ? "View muscles worked" : undefined}
                      className={`min-w-0 flex-1 truncate rounded-md text-left text-[13px] font-medium text-foreground transition-colors ${
                        item.exercise ? "hover:text-primary" : ""
                      }`}
                    >
                      {name}
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <RepsStepper
                        compact
                        value={item.reps}
                        onChange={(next) => onReps(item, next)}
                        onBlur={() => onRepsBlur(item)}
                        disabled={dayBusy}
                        allowCustom
                        ariaLabel={`${name} reps`}
                      />
                      <button
                        type="button"
                        onClick={() => onSwap(day, item)}
                        disabled={dayBusy}
                        aria-label={`Swap ${name} for another move on ${weekday}`}
                        title="Swap for another matching move"
                        className="flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                      >
                        <RotateCcw
                          size={13}
                          className={swapping ? "animate-spin" : ""}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(day, item)}
                        disabled={dayBusy}
                        aria-label={`Remove ${name} from ${weekday}`}
                        title="Remove move"
                        className="flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[#faf0ee] hover:text-error disabled:opacity-40"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                    {item.sets} set{item.sets === 1 ? "" : "s"}
                    {unitLabel ? ` · ${unitLabel}` : ""}
                    {item.weight_kg != null && item.weight_kg > 0
                      ? ` @ ${formatWeightKg(item.weight_kg)} kg`
                      : ""}
                    {item.exercise
                      ? ` · ${EXERCISE_EQUIPMENT_LABELS[item.exercise.equipment]}`
                      : ""}
                  </p>
                </li>
              )
            })}
          </ul>

          <div className="mt-3 flex flex-wrap gap-2">
            <AutoPickControl
              count={pickCount}
              onCountChange={setPickCount}
              onAutoPick={() => onAutoPick(day, pickCount)}
              loading={busy === `${day.date}:auto`}
              disabled={dayBusy && busy !== `${day.date}:auto`}
              variant="outline"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPushMore(day)}
              loading={busy === `${day.date}:more`}
              disabled={dayBusy && busy !== `${day.date}:more`}
            >
              <Plus size={14} />
              Push more +{PUSH_MORE_STEP}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPick(day)}
              disabled={dayBusy}
            >
              <Plus size={14} />
              Pick from menu
            </Button>
          </div>

          <div className="mt-3 border-t border-border pt-2.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              Short on energy or time?
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ADJUSTMENT_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onAdjust(day, kind)}
                  disabled={dayBusy}
                  className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  {busy === `${day.date}:adjust:${kind}`
                    ? "Adjusting…"
                    : ADJUSTMENT_LABELS[kind]}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {!isSkipped && items.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
          <Clock size={11} />
          <span>
            {durationMin} min · {items.length} move
            {items.length === 1 ? "" : "s"}
            {equipment ? ` · ${equipment}` : ""}
          </span>
        </p>
      )}
    </div>
  )
}

interface WorkoutPlannerProps {
  weekStart: ISODate
  today: ISODate
  onWeekChange: (next: ISODate) => void
  onToday: () => void
  tabs: ReactNode
  autoOpenAi?: boolean
  onAiAutoOpened?: () => void
}

export default function WorkoutPlanner({
  weekStart,
  today,
  onWeekChange,
  onToday,
  tabs,
  autoOpenAi = false,
  onAiAutoOpened,
}: WorkoutPlannerProps) {
  const { session, loading: authLoading, openAuth } = useAuth()
  const userId = session?.user?.id ?? null
  const { toast } = useToast()

  const [menu, setMenu] = useState<Exercise[]>([])
  const [week, setWeek] = useState<WorkoutWeek | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const [libraryOpen, setLibraryOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [muscleExercise, setMuscleExercise] = useState<Exercise | null>(null)
  const [pickerDate, setPickerDate] = useState<ISODate | null>(null)
  const [focusDate, setFocusDate] = useState<ISODate | null>(null)
  const [selectedDate, setSelectedDate] = useState<ISODate | null>(null)
  const autoAiHandledRef = useRef(false)
  const autoAiAuthRef = useRef(false)
  const pendingRepsRef = useRef<Map<string, string>>(new Map())
  const repsTimersRef = useRef<Map<string, number>>(new Map())
  const repsChainsRef = useRef<Map<string, Promise<void>>>(new Map())

  useEffect(() => {
    setSelectedDate(null)
  }, [weekStart])

  const loadWeek = useCallback(
    async (showSkeleton: boolean) => {
      if (showSkeleton) {
        setWeek(null)
        setError(null)
      }
      if (!userId) {
        setWeek(buildDemoWorkoutWeek(weekStart, today))
        setMenu(demoExercises)
        setProfile(null)
        setError(null)
        return
      }
      try {
        const [nextWeek, nextMenu, nextProfile] = await Promise.all([
          getWorkoutWeek(weekStart),
          getExercises(),
          getUserProfile(),
        ])
        setWeek(nextWeek)
        setMenu(nextMenu)
        setProfile(nextProfile)
        setError(null)
      } catch (err) {
        console.error("loadWorkoutWeek:", err)
        setError(
          messageOf(err, "Could not load your workout plan for this week."),
        )
      }
    },
    [userId, weekStart, today],
  )

  useEffect(() => {
    void loadWeek(true)
  }, [loadWeek])

  const flushItemReps = useCallback(
    async (itemId: string) => {
      const timer = repsTimersRef.current.get(itemId)
      if (timer != null) {
        window.clearTimeout(timer)
        repsTimersRef.current.delete(itemId)
      }
      const reps = pendingRepsRef.current.get(itemId)
      if (reps === undefined || !userId) return
      pendingRepsRef.current.delete(itemId)

      const previous = repsChainsRef.current.get(itemId) ?? Promise.resolve()
      const save = previous
        .catch(() => {})
        .then(() => updateSessionItem(itemId, { reps }))
      repsChainsRef.current.set(itemId, save)

      try {
        await save
      } catch (err) {
        console.error("updateSessionItem:", err)
        const isLatest = repsChainsRef.current.get(itemId) === save
        const hasNewer =
          pendingRepsRef.current.has(itemId) ||
          repsTimersRef.current.has(itemId)
        if (isLatest && !hasNewer) {
          toast(messageOf(err, "Could not save reps. Please try again."), "error")
          await loadWeek(false)
        }
      } finally {
        if (repsChainsRef.current.get(itemId) === save) {
          repsChainsRef.current.delete(itemId)
        }
      }
    },
    [loadWeek, toast, userId],
  )

  const flushAllItemSaves = useCallback(async () => {
    for (const timer of repsTimersRef.current.values()) {
      window.clearTimeout(timer)
    }
    repsTimersRef.current.clear()
    const itemIds = new Set<string>([
      ...pendingRepsRef.current.keys(),
      ...repsChainsRef.current.keys(),
    ])
    await Promise.all(
      Array.from(itemIds, async (itemId) => {
        await flushItemReps(itemId)
        const chain = repsChainsRef.current.get(itemId)
        if (chain) await chain.catch(() => {})
      }),
    )
  }, [flushItemReps])

  useEffect(() => {
    return () => {
      for (const timer of repsTimersRef.current.values()) {
        window.clearTimeout(timer)
      }
      repsTimersRef.current.clear()
      if (!userId) {
        pendingRepsRef.current.clear()
        return
      }
      const pending = Array.from(pendingRepsRef.current.entries())
      pendingRepsRef.current.clear()
      for (const [itemId, reps] of pending) {
        const previous =
          repsChainsRef.current.get(itemId) ?? Promise.resolve()
        void previous
          .catch(() => {})
          .then(() => updateSessionItem(itemId, { reps }))
          .catch((err) => {
            console.error("updateSessionItem on leave:", err)
          })
      }
    }
  }, [userId])

  useEffect(() => {
    if (!autoOpenAi) {
      autoAiHandledRef.current = false
      autoAiAuthRef.current = false
      return
    }
    if (autoAiHandledRef.current || authLoading) return
    if (!userId) {
      if (!autoAiAuthRef.current) {
        autoAiAuthRef.current = true
        openAuth()
      }
      return
    }
    autoAiHandledRef.current = true
    autoAiAuthRef.current = false
    setAiOpen(true)
    onAiAutoOpened?.()
  }, [autoOpenAi, userId, authLoading, openAuth, onAiAutoOpened])

  async function refreshMenu() {
    if (!userId) return
    setMenu(await getExercises())
  }

  function requireUser(): boolean {
    if (!userId) {
      openAuth()
      return false
    }
    return true
  }

  function handleUpdateReps(item: WorkoutItemView, reps: string) {
    if (!userId) return
    setWeek((prev) => patchItemReps(prev, item.id, reps))
    pendingRepsRef.current.set(item.id, reps)
    const existing = repsTimersRef.current.get(item.id)
    if (existing != null) window.clearTimeout(existing)
    const timer = window.setTimeout(() => {
      repsTimersRef.current.delete(item.id)
      void flushItemReps(item.id)
    }, ITEM_REPS_DEBOUNCE_MS)
    repsTimersRef.current.set(item.id, timer)
  }

  function handleRepsBlur(item: WorkoutItemView) {
    void flushItemReps(item.id)
  }

  async function runAction(
    key: string,
    fallback: string,
    work: () => Promise<void>,
  ): Promise<boolean> {
    if (busy) return false
    setBusy(key)
    try {
      await flushAllItemSaves()
      await work()
      return true
    } catch (err) {
      console.error("workout action:", key, err)
      toast(messageOf(err, fallback), "error")
      return false
    } finally {
      setBusy(null)
    }
  }

  function handleOpenLibrary() {
    if (!requireUser()) return
    setLibraryOpen(true)
  }

  function handleOpenAi() {
    if (!requireUser()) return
    setAiOpen(true)
  }

  async function handleAiApplied(summary: AppliedWorkoutPlanSummary) {
    const currentWeekStart = startOfWeek(parseISODate(today))
    if (weekStart !== currentWeekStart) {
      onWeekChange(currentWeekStart)
    } else {
      await loadWeek(false)
    }
    const parts: string[] = []
    if (summary.addedMoves > 0) {
      parts.push(
        `${summary.addedMoves} new move${
          summary.addedMoves === 1 ? "" : "s"
        } added to your menu`,
      )
    } else {
      parts.push("Your existing menu moves were reused")
    }
    if (summary.scheduledDays > 0) {
      parts.push(
        `${summary.scheduledDays} day${
          summary.scheduledDays === 1 ? "" : "s"
        } prefilled this week`,
      )
    }
    if (summary.preservedDays > 0) {
      parts.push(
        `${summary.preservedDays} completed or skipped day${
          summary.preservedDays === 1 ? "" : "s"
        } kept`,
      )
    }
    toast(parts.join(" · "))
  }

  async function handleAddStarter() {
    if (!userId) return
    const added = await addStarterExercises()
    await refreshMenu()
    if (added.length === 0) {
      toast("Starter moves are already in your menu", "info")
    } else {
      toast(
        `${added.length} starter move${
          added.length === 1 ? "" : "s"
        } added to your menu`,
      )
    }
  }

  async function handleAddExercise(input: ExerciseInput) {
    if (!userId) throw new Error("Sign in to edit your menu.")
    const lower = input.name.trim().toLowerCase()
    const clash = menu.find(
      (exercise) => exercise.name.trim().toLowerCase() === lower,
    )
    if (clash) throw new Error(`“${clash.name}” is already in your menu.`)
    const created = await addExercise(input)
    await refreshMenu()
    toast(`${created.name} added to your menu`)
  }

  async function handleUpdateExercise(id: string, input: ExerciseInput) {
    if (!userId) throw new Error("Sign in to edit your menu.")
    const lower = input.name.trim().toLowerCase()
    const clash = menu.find(
      (exercise) =>
        exercise.id !== id && exercise.name.trim().toLowerCase() === lower,
    )
    if (clash) throw new Error(`“${clash.name}” is already in your menu.`)
    await updateExercise(id, input)
    await refreshMenu()
    await loadWeek(false)
    toast(`${input.name.trim()} updated`)
  }

  async function handleDeleteExercise(id: string) {
    if (!userId) throw new Error("Sign in to edit your menu.")
    const name = menu.find((exercise) => exercise.id === id)?.name ?? "Move"
    await deleteExercise(id)
    await refreshMenu()
    await loadWeek(false)
    toast(`${name} removed from your menu`)
  }

  async function handleAutoPick(day: WorkoutDayView, count: AutoPickCount) {
    if (!requireUser()) return
    if (menu.length === 0) {
      toast("Add a few moves to your menu first", "info")
      return
    }
    if (day.focus_key === "rest" || day.is_rest_day) return

    const picked = autoPickExercises({
      menu,
      focusKey: day.focus_key,
      usage: week?.usage ?? {},
      count,
      sessionDate: day.date,
    })
    if (picked.length === 0) {
      toast(
        `No moves in your menu match ${WORKOUT_FOCUS_LABELS[day.focus_key]} yet`,
        "info",
      )
      return
    }

    await runAction(
      `${day.date}:auto`,
      "Could not auto-pick moves",
      async () => {
        const session = await ensureWorkoutSession(day.date)
        await replaceSessionExercises(session.id, picked)
        await loadWeek(false)
        if (picked.length < count) {
          toast(
            `Picked ${picked.length} matching move${
              picked.length === 1 ? "" : "s"
            } — add more to your menu for a fuller day`,
            "info",
          )
        } else {
          toast(`${picked.length} moves picked for ${weekdayName(day.date)}`)
        }
      },
    )
  }

  async function handlePushMore(day: WorkoutDayView) {
    if (!requireUser()) return
    if (menu.length === 0) {
      toast("Add a few moves to your menu first", "info")
      return
    }
    if (day.focus_key === "rest" || day.is_rest_day) return

    const picked = autoPickExercises({
      menu,
      focusKey: day.focus_key,
      usage: week?.usage ?? {},
      excludeIds: day.items.map((item) => item.exercise_id),
      count: PUSH_MORE_STEP,
      sessionDate: day.date,
    })
    if (picked.length === 0) {
      toast(
        `No more matching moves left in your menu for ${WORKOUT_FOCUS_LABELS[day.focus_key]} — add a few more to push further`,
        "info",
      )
      return
    }

    await runAction(
      `${day.date}:more`,
      "Could not add more moves",
      async () => {
        const session = await ensureWorkoutSession(day.date)
        for (const exercise of picked) {
          await addSessionExercise(session.id, exercise)
        }
        await loadWeek(false)
        if (picked.length < PUSH_MORE_STEP) {
          toast(
            `Added ${picked.length} more — that's every matching move in your menu`,
            "info",
          )
        } else {
          toast(
            `${picked.length} more moves added to ${weekdayName(day.date)}`,
          )
        }
      },
    )
  }

  async function handlePick(day: WorkoutDayView, exercises: Exercise[]) {
    if (!requireUser()) return
    if (exercises.length === 0) return
    const ok = await runAction(
      `${day.date}:pick`,
      "Could not add those moves",
      async () => {
        const session = await ensureWorkoutSession(day.date)
        for (const exercise of exercises) {
          await addSessionExercise(session.id, exercise)
        }
        await loadWeek(false)
        toast(
          `${exercises.length} move${
            exercises.length === 1 ? "" : "s"
          } added to ${weekdayName(day.date)}`,
        )
      },
    )
    if (ok) setPickerDate(null)
  }

  async function handleSwap(day: WorkoutDayView, item: WorkoutItemView) {
    if (!requireUser()) return
    const replacement = pickSwapExercise({
      menu,
      current: item.exercise,
      focusKey: day.focus_key,
      usage: week?.usage ?? {},
      excludeIds: day.items.map((existing) => existing.exercise_id),
      sessionDate: day.date,
    })
    if (!replacement) {
      toast("No other matching move in your menu to swap in", "info")
      return
    }
    await runAction(
      `${day.date}:swap:${item.id}`,
      "Could not swap that move",
      async () => {
        await replaceSessionItem(item.id, replacement)
        await loadWeek(false)
        toast(`Swapped in ${replacement.name}`)
      },
    )
  }

  async function handleRemove(day: WorkoutDayView, item: WorkoutItemView) {
    if (!requireUser()) return
    await runAction(
      `${day.date}:remove:${item.id}`,
      "Could not remove that move",
      async () => {
        await removeSessionItem(item.id)
        await loadWeek(false)
        toast(`${item.exercise?.name ?? "Move"} removed`)
      },
    )
  }

  async function handleAdjust(day: WorkoutDayView, kind: AdjustmentKind) {
    if (!requireUser()) return
    await runAction(
      `${day.date}:adjust:${kind}`,
      "Could not adjust this session",
      async () => {
        const session = day.session ?? (await ensureWorkoutSession(day.date))
        const result = planAdjustment({
          kind,
          focusKey: day.focus_key,
          items: day.items,
          menu,
          usage: week?.usage ?? {},
          sessionDate: day.date,
          durationMin: session.duration_min,
        })
        if (!result.changed) {
          toast(result.message, "info")
          return
        }
        await applyWorkoutAdjustment(session.id, result)
        await loadWeek(false)
        toast(result.message)
      },
    )
  }

  async function handleApplyFocus(
    day: WorkoutDayView,
    focusKey: WorkoutFocusKey,
  ) {
    if (!requireUser()) return
    const ok = await runAction(
      `${day.date}:focus`,
      "Could not update that day's focus",
      async () => {
        await updateWorkoutSplitDay(weekdayIndex(day.date), focusKey)
        await loadWeek(false)
        toast(
          `Every ${weekdayName(day.date)} is now ${WORKOUT_FOCUS_LABELS[focusKey]}`,
        )
      },
    )
    if (ok) setFocusDate(null)
  }

  const trainingDays = week
    ? week.days.filter((day) => !day.is_rest_day).length
    : 0
  const doneDays = week
    ? week.days.filter((day) => day.session?.status === "completed").length
    : 0

  const subtitle = !week
    ? "Plan your week of movement, pick from your menu, and finish it in a tap."
    : `${doneDays} of ${trainingDays} workout${
        trainingDays === 1 ? "" : "s"
      } done · ${menu.length} menu move${menu.length === 1 ? "" : "s"}`

  const todayIndex = week
    ? week.days.findIndex((day) => day.date === today)
    : -1
  const selectedDay = selectedDate
    ? (week?.days.find((day) => day.date === selectedDate) ?? null)
    : null
  const activeDay =
    selectedDay ?? week?.days[todayIndex >= 0 ? todayIndex : 0] ?? null

  const pickerDay = pickerDate
    ? (week?.days.find((day) => day.date === pickerDate) ?? null)
    : null
  const focusDay = focusDate
    ? (week?.days.find((day) => day.date === focusDate) ?? null)
    : null

  return (
    <PageContainer maxWidth="max-w-6xl">
      <PageHeader
        title="Weekly Plan"
        subtitle={subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={handleOpenAi}>
              <Sparkles size={14} />
              Build with AI
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleOpenLibrary}
            >
              <Dumbbell size={14} />
              My menu · {menu.length}
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <WeekNavigator
            weekStart={weekStart}
            onChange={onWeekChange}
            onToday={onToday}
          />
          {tabs}
        </div>
      </PageHeader>

      {error ? (
        <ErrorState message={error} onRetry={() => void loadWeek(true)} />
      ) : !week ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardSkeleton rows={4} />
          </Card>
          <Card>
            <CardSkeleton rows={4} />
          </Card>
        </div>
      ) : (
        <>
          {menu.length === 0 && (
            <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm shadow-black/[0.02] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sage text-secondary-foreground">
                  <Sparkles size={15} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Your move menu is empty
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Add a few moves yourself, or let AI build a week and starter
                    menu from your goal.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleOpenLibrary}
                >
                  <Dumbbell size={14} />
                  Add moves
                </Button>
                <Button size="sm" onClick={handleOpenAi}>
                  <Sparkles size={14} />
                  Build with AI
                </Button>
              </div>
            </div>
          )}

          <div className="lg:hidden">
            <div className="mb-4 flex gap-2 overflow-x-auto px-1 pb-2 -mx-1">
              {week.days.map((day) => {
                const active = day.date === activeDay?.date
                const Icon = WORKOUT_FOCUS_ICONS[day.focus_key]
                const isToday = day.date === today
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(day.date)}
                    aria-pressed={active}
                    className={`flex shrink-0 flex-col items-start gap-0.5 rounded-xl border px-3.5 py-2 text-left transition-all ${
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/25"
                        : "border-border bg-card text-foreground hover:bg-muted"
                    }`}
                  >
                    <span className="flex items-center gap-1 text-xs font-semibold">
                      {shortWeekday(day.date)}
                      {isToday && (
                        <span
                          className={`text-[9px] font-bold uppercase tracking-wide ${
                            active
                              ? "text-primary-foreground/80"
                              : "text-muted-foreground"
                          }`}
                        >
                          today
                        </span>
                      )}
                    </span>
                    <span
                      className={`flex items-center gap-1 text-[11px] ${
                        active
                          ? "text-primary-foreground/85"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Icon size={11} />
                      {WORKOUT_FOCUS_SHORT_LABELS[day.focus_key]}
                    </span>
                    <span
                      className={`tabular text-[10px] ${
                        active
                          ? "text-primary-foreground/75"
                          : "text-muted-foreground"
                      }`}
                    >
                      {parseISODate(day.date).getDate()}{" "}
                      {parseISODate(day.date).toLocaleDateString(undefined, {
                        month: "short",
                      })}
                      {day.session?.status === "completed" ? " · done" : ""}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {activeDay && (
            <MuscleFocusCard
              day={activeDay}
              days={week.days}
              today={today}
              onSelectDate={setSelectedDate}
            />
          )}

          <div className="lg:hidden">
            {activeDay && (
              <DayCard
                day={activeDay}
                today={today}
                busy={busy}
                onFocus={(day) => setFocusDate(day.date)}
                onAutoPick={(day, count) => void handleAutoPick(day, count)}
                onPushMore={(day) => void handlePushMore(day)}
                onPick={(day) => setPickerDate(day.date)}
                onSwap={(day, item) => void handleSwap(day, item)}
                onRemove={(day, item) => void handleRemove(day, item)}
                onReps={handleUpdateReps}
                onRepsBlur={handleRepsBlur}
                onAdjust={(day, kind) => void handleAdjust(day, kind)}
                onShowMuscles={(exercise) => setMuscleExercise(exercise)}
              />
            )}
          </div>

          <div className="hidden gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-3">
            {week.days.map((day) => (
              <DayCard
                key={day.date}
                day={day}
                today={today}
                busy={busy}
                onFocus={(target) => setFocusDate(target.date)}
                onAutoPick={(target, count) =>
                  void handleAutoPick(target, count)
                }
                onPushMore={(target) => void handlePushMore(target)}
                onPick={(target) => setPickerDate(target.date)}
                onSwap={(target, item) => void handleSwap(target, item)}
                onRemove={(target, item) => void handleRemove(target, item)}
                onReps={handleUpdateReps}
                onRepsBlur={handleRepsBlur}
                onAdjust={(target, kind) => void handleAdjust(target, kind)}
                onShowMuscles={(exercise) => setMuscleExercise(exercise)}
              />
            ))}
          </div>

          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Finishing a session adds it to your Activity journal as one workout
            — nothing is logged twice. Completed days keep the focus and moves
            you actually did.
          </p>
        </>
      )}

      {pickerDay && pickerDay.focus_key !== "rest" && (
        <ExercisePickerModal
          open
          onClose={() => {
            if (busy !== `${pickerDay.date}:pick`) setPickerDate(null)
          }}
          focusKey={pickerDay.focus_key}
          menu={menu}
          alreadyIds={pickerDay.items.map((item) => item.exercise_id)}
          dayLabel={weekdayName(pickerDay.date)}
          busy={busy === `${pickerDay.date}:pick`}
          onPick={(exercises) => handlePick(pickerDay, exercises)}
          onOpenLibrary={() => {
            setPickerDate(null)
            setLibraryOpen(true)
          }}
        />
      )}

      <FocusPickerModal
        open={Boolean(focusDay)}
        onClose={() => {
          if (busy !== `${focusDate}:focus`) setFocusDate(null)
        }}
        weekdayLabel={focusDay ? weekdayName(focusDay.date) : ""}
        current={focusDay?.focus_key ?? "rest"}
        busy={busy === `${focusDate}:focus`}
        onApply={async (focusKey) => {
          if (focusDay) await handleApplyFocus(focusDay, focusKey)
        }}
      />

      {muscleExercise && (
        <ExerciseMuscleModal
          open
          exercise={muscleExercise}
          onClose={() => setMuscleExercise(null)}
        />
      )}

      <ExerciseLibraryModal
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        menu={menu}
        onAddStarter={handleAddStarter}
        onAdd={handleAddExercise}
        onUpdate={handleUpdateExercise}
        onDelete={handleDeleteExercise}
      />

      <WorkoutAiModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        signedIn={Boolean(userId)}
        profile={profile}
        existingMenu={menu}
        onSignIn={openAuth}
        onApplied={handleAiApplied}
      />
    </PageContainer>
  )
}
