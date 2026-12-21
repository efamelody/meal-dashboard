import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCheck,
  ClipboardList,
  Clock,
  Dumbbell,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react"
import { useAuth } from "../context/AuthContext"
import { useToast } from "../components/Toast"
import { PageContainer, PageHeader } from "../components/PageHeader"
import {
  Badge,
  Button,
  Card,
  CardHead,
  CardSkeleton,
  EmptyState,
  ErrorState,
  InlineNote,
  Modal,
  SegmentedControl,
} from "../components/ui"
import UniversalActivityForm from "../components/activity/UniversalActivityForm"
import CalorieEstimateCard from "../components/activity/CalorieEstimateCard"
import ExercisePickerModal from "../components/workout/ExercisePickerModal"
import AutoPickControl from "../components/workout/AutoPickControl"
import RepsStepper from "../components/workout/RepsStepper"
import {
  ACTIVITY_ICONS,
  ACTIVITY_TYPES,
  FEELS,
  FEEL_META,
  activityDisplayLabel,
} from "../lib/activityMeta"
import {
  MAX_DURATION_MIN,
  emptyActivityForm,
  toActivityInput,
  validateActivityForm,
  type ActivityFormErrors,
  type ActivityFormValue,
} from "../lib/activityForm"
import { estimateCalories } from "../lib/calorieEstimate"
import {
  addActivity,
  addSessionExercise,
  applyWorkoutAdjustment,
  completeWorkoutSession,
  createPost,
  deleteActivity,
  ensureWorkoutSession,
  getActivities,
  getExercises,
  getUserProfile,
  getWorkoutWeek,
  replaceSessionExercises,
  updateActivity,
  updateSessionItem,
  type WorkoutItemChanges,
} from "../lib/db"
import {
  buildDemoActivities,
  buildDemoWorkoutWeek,
  demoExercises,
  demoProfile,
} from "../lib/demo"
import { FEATURES } from "../lib/features"
import {
  addDays,
  isISODate,
  parseISODate,
  startOfWeek,
  toISODate,
} from "../lib/dates"
import {
  ADJUSTMENT_KINDS,
  ADJUSTMENT_LABELS,
  autoPickExercises,
  DEFAULT_AUTO_PICK_COUNT,
  formatWeightKg,
  PUSH_MORE_STEP,
  planAdjustment,
  type AdjustmentKind,
  type AutoPickCount,
} from "../lib/workoutPlan"
import {
  EXERCISE_EQUIPMENT_LABELS,
  WORKOUT_FOCUS_ICONS,
  WORKOUT_FOCUS_LABELS,
  summarizeEquipment,
} from "../lib/workoutMeta"
import type {
  Activity,
  ActivityType,
  Exercise,
  Feel,
  UserProfile,
  WorkoutItemView,
  WorkoutWeek,
} from "../lib/types"

const TODAY = toISODate(new Date())
const LIST_START = addDays(TODAY, -13)
const TODAY_WEEKDAY = parseISODate(TODAY).toLocaleDateString(undefined, {
  weekday: "long",
})
const ACTIVITY_TYPE_SET = new Set<string>(ACTIVITY_TYPES)
const ITEM_EDIT_DEBOUNCE_MS = 600

function patchWorkoutItem(
  week: WorkoutWeek | null,
  itemId: string,
  changes: WorkoutItemChanges,
): WorkoutWeek | null {
  if (!week) return week
  let matched = false
  const days = week.days.map((day) => {
    if (!day.items.some((item) => item.id === itemId)) return day
    matched = true
    return {
      ...day,
      items: day.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              ...(changes.sets !== undefined ? { sets: changes.sets } : {}),
              ...(changes.reps !== undefined ? { reps: changes.reps } : {}),
              ...(changes.weight_kg !== undefined
                ? { weight_kg: changes.weight_kg }
                : {}),
            }
          : item,
      ),
    }
  })
  return matched ? { ...week, days } : week
}

type ActivityTab = "plan" | "quick"

const fieldLabelCls = "mb-1.5 block text-[13px] font-medium text-foreground"
const modalFieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring"

function prefillFromParams(
  params: URLSearchParams,
): Partial<ActivityFormValue> {
  const next: Partial<ActivityFormValue> = {}
  const category = params.get("category")
  if (category && ACTIVITY_TYPE_SET.has(category)) {
    next.category = (category as ActivityType)
  }
  const name = params.get("name")?.trim()
  if (name) next.name = name.slice(0, 60)
  const duration = params.get("duration")
  if (duration) {
    const mins = Number(duration)
    if (Number.isFinite(mins) && mins >= 1 && mins <= MAX_DURATION_MIN) {
      next.durationMin = String(Math.round(mins))
    }
  }
  const date = params.get("date")
  if (date && isISODate(date)) next.date = date
  return next
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

interface PlanItemRowProps {
  item: WorkoutItemView
  disabled: boolean
  busy: boolean
  onToggle: () => void
  onUpdate: (changes: WorkoutItemChanges) => void
  onFlush: () => void
}

function PlanItemRow({
  item,
  disabled,
  busy,
  onToggle,
  onUpdate,
  onFlush,
}: PlanItemRowProps) {
  const [sets, setSets] = useState(String(item.sets))
  const [weight, setWeight] = useState(
    item.weight_kg != null ? formatWeightKg(item.weight_kg) : "",
  )

  useEffect(() => {
    setSets(String(item.sets))
  }, [item.sets])

  useEffect(() => {
    setWeight(item.weight_kg != null ? formatWeightKg(item.weight_kg) : "")
  }, [item.weight_kg])

  function commitSets() {
    const value = Number(sets)
    if (Number.isInteger(value) && value >= 1 && value <= 10) {
      if (value !== item.sets) onUpdate({ sets: value })
    } else {
      setSets(String(item.sets))
    }
    onFlush()
  }

  function commitReps(next: string) {
    if (!next.trim() || next === item.reps) return
    onUpdate({ reps: next })
  }

  function commitWeight() {
    const raw = weight.trim()
    if (raw === "") {
      if (item.weight_kg != null) onUpdate({ weight_kg: null })
      onFlush()
      return
    }
    const value = Number(raw)
    if (Number.isFinite(value) && value >= 0 && value <= 1000) {
      if (value !== item.weight_kg) onUpdate({ weight_kg: value })
    } else {
      setWeight(item.weight_kg != null ? formatWeightKg(item.weight_kg) : "")
    }
    onFlush()
  }

  const inputCls =
    "w-full rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground tabular focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
  const labelCls =
    "mb-1 block text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
  const name = item.exercise?.name ?? "Move no longer in menu"

  return (
    <li
      className={`rounded-xl border p-3 transition-colors ${
        item.is_completed
          ? "border-[#dde6d6] bg-sage/40"
          : "border-border bg-background"
      }`}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={item.is_completed}
          aria-label={
            item.is_completed
              ? `Mark ${name} as not done`
              : `Mark ${name} as done`
          }
          onClick={onToggle}
          disabled={disabled}
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors disabled:opacity-50 ${
            item.is_completed
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-transparent hover:border-ring"
          }`}
        >
          <Check size={12} />
        </button>
        <div className="min-w-0 flex-1">
          <p
            className={`text-sm font-medium ${
              item.is_completed
                ? "text-muted-foreground line-through"
                : "text-foreground"
            }`}
          >
            {name}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {item.exercise
              ? EXERCISE_EQUIPMENT_LABELS[item.exercise.equipment]
              : "Not in menu"}
            {busy ? " · saving…" : ""}
          </p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="block">
              <span className={labelCls}>Sets</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                step={1}
                value={sets}
                onChange={(e) => setSets(e.target.value)}
                onBlur={commitSets}
                disabled={disabled}
                className={inputCls}
              />
            </label>
            <div className="min-w-0">
              <span className={`${labelCls} block`}>Reps</span>
              <RepsStepper
                value={item.reps}
                onChange={commitReps}
                onBlur={onFlush}
                disabled={disabled}
                allowCustom
                ariaLabel={`Reps for ${name}`}
                className="w-full"
              />
            </div>
            <label className="block">
              <span className={labelCls}>Weight (kg)</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step={0.5}
                value={weight}
                placeholder="—"
                onChange={(e) => setWeight(e.target.value)}
                onBlur={commitWeight}
                disabled={disabled}
                className={inputCls}
              />
            </label>
          </div>
        </div>
      </div>
    </li>
  )
}

export default function ActivityLogPage() {
  const { session, openAuth } = useAuth()
  const userId = session?.user?.id ?? null
  const { toast } = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const tab: ActivityTab =
    searchParams.get("tab") === "quick" ? "quick" : "plan"

  const prefillKey = tab === "quick" ? searchParams.toString() : ""

  const [form, setForm] = useState<ActivityFormValue>(() =>
    emptyActivityForm(TODAY),
  )
  const [errors, setErrors] = useState<ActivityFormErrors>({})
  const [saving, setSaving] = useState(false)

  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [previewActivities, setPreviewActivities] = useState<Activity[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [workoutWeek, setWorkoutWeek] = useState<WorkoutWeek | null>(null)
  const [workoutMenu, setWorkoutMenu] = useState<Exercise[]>([])
  const [planLoading, setPlanLoading] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)
  const [planBusy, setPlanBusy] = useState<string | null>(null)
  const [autoPickCount, setAutoPickCount] = useState<AutoPickCount>(
    DEFAULT_AUTO_PICK_COUNT,
  )
  const [pickerOpen, setPickerOpen] = useState(false)
  const [finishOpen, setFinishOpen] = useState(false)
  const [finishFeel, setFinishFeel] = useState<Feel | "">("")
  const [finishDuration, setFinishDuration] = useState("30")
  const [finishNotes, setFinishNotes] = useState("")
  const [finishError, setFinishError] = useState<string | null>(null)
  const [completing, setCompleting] = useState(false)
  const pendingItemEditsRef = useRef<Record<string, WorkoutItemChanges>>({})
  const itemEditTimersRef = useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({})
  const itemSaveChainsRef = useRef<Record<string, Promise<void>>>({})

  useEffect(() => {
    if (!prefillKey) return
    const prefill = prefillFromParams(new URLSearchParams(prefillKey))
    if (Object.keys(prefill).length === 0) return
    setForm((prev) => ({ ...prev, ...prefill }))
    setErrors({})
  }, [prefillKey])

  function changeTab(next: ActivityTab) {
    const sp = new URLSearchParams(searchParams)
    if (next === "quick") sp.set("tab", "quick")
    else sp.delete("tab")
    sp.delete("category")
    sp.delete("name")
    sp.delete("duration")
    sp.delete("date")
    setSearchParams(sp)
  }

  useEffect(() => {
    setPickerOpen(false)
    setFinishOpen(false)
  }, [tab])

  const load = useCallback(async () => {
    setLoadError(null)
    if (!userId) {
      setProfile(demoProfile)
      setActivities(buildDemoActivities(LIST_START, TODAY))
      setLoading(false)
      return
    }
    try {
      const [p, acts] = await Promise.all([
        getUserProfile(),
        getActivities(LIST_START, TODAY),
      ])
      setProfile(p)
      setActivities(acts)
    } catch (err) {
      console.error("activity load:", err)
      setLoadError("Could not load your recent activities.")
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    load()
  }, [load])

  const loadPlan = useCallback(
    async (showSkeleton: boolean) => {
      if (showSkeleton) {
        setWorkoutWeek(null)
        setPlanError(null)
        setPlanLoading(true)
      }
      if (!userId) {
        setWorkoutWeek(
          buildDemoWorkoutWeek(startOfWeek(parseISODate(TODAY)), TODAY),
        )
        setWorkoutMenu(demoExercises)
        setPlanLoading(false)
        return
      }
      try {
        const [week, menu] = await Promise.all([
          getWorkoutWeek(startOfWeek(parseISODate(TODAY))),
          getExercises(),
        ])
        setWorkoutWeek(week)
        setWorkoutMenu(menu)
        setPlanError(null)
      } catch (err) {
        console.error("activity workout load:", err)
        setPlanError(
          messageOf(err, "Could not load today's workout plan. Try again."),
        )
      } finally {
        setPlanLoading(false)
      }
    },
    [userId],
  )

  const flushItemSave = useCallback(
    (itemId: string): Promise<void> => {
      const timer = itemEditTimersRef.current[itemId]
      if (timer) {
        clearTimeout(timer)
        delete itemEditTimersRef.current[itemId]
      }
      const changes = pendingItemEditsRef.current[itemId]
      if (!changes) {
        return itemSaveChainsRef.current[itemId] ?? Promise.resolve()
      }
      delete pendingItemEditsRef.current[itemId]
      const previous = itemSaveChainsRef.current[itemId] ?? Promise.resolve()
      const next = previous.catch(() => undefined).then(async () => {
        try {
          await updateSessionItem(itemId, changes)
        } catch (err) {
          console.error("updateSessionItem:", err)
          toast(messageOf(err, "Could not save that change"), "error")
          if (
            !pendingItemEditsRef.current[itemId] &&
            !itemEditTimersRef.current[itemId]
          ) {
            await loadPlan(false)
          }
        }
      })
      itemSaveChainsRef.current[itemId] = next
      void next.finally(() => {
        if (itemSaveChainsRef.current[itemId] === next) {
          delete itemSaveChainsRef.current[itemId]
        }
      })
      return next
    },
    [loadPlan, toast],
  )

  const flushAllItemSaves = useCallback(async () => {
    const ids = new Set([
      ...Object.keys(pendingItemEditsRef.current),
      ...Object.keys(itemEditTimersRef.current),
      ...Object.keys(itemSaveChainsRef.current),
    ])
    await Promise.all(Array.from(ids, (itemId) => flushItemSave(itemId)))
  }, [flushItemSave])

  useEffect(() => {
    if (tab === "quick") void flushAllItemSaves()
  }, [tab, flushAllItemSaves])

  useEffect(() => {
    return () => {
      for (const timer of Object.values(itemEditTimersRef.current)) {
        clearTimeout(timer)
      }
      itemEditTimersRef.current = {}
      const pending = pendingItemEditsRef.current
      pendingItemEditsRef.current = {}
      for (const [itemId, changes] of Object.entries(pending)) {
        void updateSessionItem(itemId, changes).catch((err) => {
          console.error("updateSessionItem flush on leave:", err)
        })
      }
    }
  }, [])

  useEffect(() => {
    if (tab !== "plan") return
    void loadPlan(true)
  }, [tab, loadPlan])

  function patch(next: Partial<ActivityFormValue>) {
    setForm((prev) => ({ ...prev, ...next }))
    setErrors((prev) => {
      if (!Object.keys(prev).length) return prev
      const cleared = { ...prev }
      for (const key of Object.keys(next) as Array<keyof ActivityFormValue>) {
        if (key in cleared) delete cleared[(key as keyof ActivityFormErrors)]
      }
      return cleared
    })
  }

  // ── Save ──────────────────────────────────────────────────────────
  async function handleSave() {
    const found = validateActivityForm(form)
    setErrors(found)
    if (Object.keys(found).length) {
      toast("Check the highlighted fields", "error")
      const FIELD_IDS: Record<string, string> = {
        name: "act-name",
        durationMin: "act-duration",
        date: "act-date",
        shareNote: "act-share-note",
      }
      const first = Object.keys(found)[0]
      document.getElementById(FIELD_IDS[first] ?? "")?.focus()
      return
    }

    setSaving(true)
    try {
      const input = toActivityInput(form, TODAY)

      if (!userId) {
        const local: Activity = {
          id: `preview-${Date.now()}`,
          user_id: "preview",
          ...input,
        }
        setPreviewActivities((prev) => [local, ...prev])
        if (form.share) {
          toast(
            "Sharing needs an account — saved privately in this preview",
            "info",
          )
        } else {
          toast("Saved in this preview — sign in to keep it", "info")
        }
      } else {
        const saved = await addActivity(input)
        let shared = false
        if (form.share) {
          try {
            await createPost({
              kind: "activity",
              description: "",
              content: form.shareNote.trim(),
              snapshot: {
                activity_type: saved.activity_type,
                name: saved.name ?? undefined,
                duration_min: saved.duration_min,
                status: saved.status,
                intensity: saved.intensity ?? undefined,
                feel: saved.feel ?? undefined,
              },
            })
            shared = true
          } catch (err) {
            console.error("share activity:", err)
            toast(
              "Saved — but sharing failed. You can share it from Community.",
              "error",
            )
          }
          if (shared) {
            try {
              await updateActivity(saved.id, {
                shared_at: new Date().toISOString(),
              })
            } catch (err) {
              console.error("update shared_at:", err)
            }
          }
        }
        await load()
        if (!form.share) {
          toast("Activity saved — private to you")
        } else if (shared) {
          toast("Activity saved and shared with friends")
        }
      }

      setForm(emptyActivityForm(form.date))
      setErrors({})
    } catch (err) {
      console.error("addActivity:", err)
      toast("Could not save the activity — try again", "error")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(activity: Activity) {
    if (activity.user_id === "preview") {
      setPreviewActivities((prev) => prev.filter((a) => a.id !== activity.id))
      toast("Removed from this preview", "info")
      return
    }
    try {
      await deleteActivity(activity.id)
      await load()
      toast("Activity removed", "info")
    } catch (err) {
      console.error("deleteActivity:", err)
      toast("Could not remove the activity", "error")
    }
  }

  function requireUser(): boolean {
    if (!userId) {
      openAuth()
      return false
    }
    return true
  }

  async function runPlanAction(
    key: string,
    fallback: string,
    work: () => Promise<void>,
  ): Promise<boolean> {
    if (planBusy) return false
    setPlanBusy(key)
    try {
      await flushAllItemSaves()
      await work()
      return true
    } catch (err) {
      console.error("activity plan action:", key, err)
      toast(messageOf(err, fallback), "error")
      return false
    } finally {
      setPlanBusy(null)
    }
  }

  const planDay = workoutWeek?.days.find((day) => day.date === TODAY) ?? null

  async function handleToggleItem(item: WorkoutItemView) {
    if (!requireUser()) return
    await runPlanAction(
      `item:${item.id}`,
      "Could not update that move",
      async () => {
        await updateSessionItem(item.id, { is_completed: !item.is_completed })
        await loadPlan(false)
      },
    )
  }

  function handleUpdateItem(itemId: string, changes: WorkoutItemChanges) {
    if (!requireUser()) return
    pendingItemEditsRef.current[itemId] = {
      ...pendingItemEditsRef.current[itemId],
      ...changes,
    }
    setWorkoutWeek((prev) => patchWorkoutItem(prev, itemId, changes))
    const existing = itemEditTimersRef.current[itemId]
    if (existing) clearTimeout(existing)
    itemEditTimersRef.current[itemId] = setTimeout(() => {
      delete itemEditTimersRef.current[itemId]
      void flushItemSave(itemId)
    }, ITEM_EDIT_DEBOUNCE_MS)
  }

  function handleFlushItem(itemId: string) {
    void flushItemSave(itemId)
  }

  async function handleAutoPick(count: AutoPickCount) {
    if (!requireUser() || !planDay) return
    if (planDay.is_rest_day || planDay.focus_key === "rest") return
    if (workoutMenu.length === 0) {
      toast("Add a few moves to your menu first", "info")
      return
    }
    const picked = autoPickExercises({
      menu: workoutMenu,
      focusKey: planDay.focus_key,
      usage: workoutWeek?.usage ?? {},
      count,
      sessionDate: TODAY,
    })
    if (picked.length === 0) {
      toast(
        `No moves in your menu match ${WORKOUT_FOCUS_LABELS[planDay.focus_key]} yet`,
        "info",
      )
      return
    }
    await runPlanAction("auto", "Could not auto-pick moves", async () => {
      const session = await ensureWorkoutSession(TODAY)
      await replaceSessionExercises(session.id, picked)
      await loadPlan(false)
      if (picked.length < count) {
        toast(
          `Picked ${picked.length} matching move${
            picked.length === 1 ? "" : "s"
          } — add more to your menu for a fuller day`,
          "info",
        )
      } else {
        toast(`${picked.length} moves picked for today`)
      }
    })
  }

  async function handlePick(exercises: Exercise[]) {
    if (!requireUser() || exercises.length === 0) return
    const ok = await runPlanAction(
      "pick",
      "Could not add those moves",
      async () => {
        const session = await ensureWorkoutSession(TODAY)
        for (const exercise of exercises) {
          await addSessionExercise(session.id, exercise)
        }
        await loadPlan(false)
        toast(
          `${exercises.length} move${
            exercises.length === 1 ? "" : "s"
          } added to today`,
        )
      },
    )
    if (ok) setPickerOpen(false)
  }

  async function handlePushMore() {
    if (!requireUser() || !planDay) return
    if (planDay.is_rest_day || planDay.focus_key === "rest") return
    if (workoutMenu.length === 0) {
      toast("Add a few moves to your menu first", "info")
      return
    }
    const picked = autoPickExercises({
      menu: workoutMenu,
      focusKey: planDay.focus_key,
      usage: workoutWeek?.usage ?? {},
      excludeIds: planDay.items.map((item) => item.exercise_id),
      count: PUSH_MORE_STEP,
      sessionDate: TODAY,
    })
    if (picked.length === 0) {
      toast(
        `No more matching moves left in your menu for ${WORKOUT_FOCUS_LABELS[planDay.focus_key]} — add a few more to push further`,
        "info",
      )
      return
    }
    await runPlanAction("more", "Could not add more moves", async () => {
      const session = await ensureWorkoutSession(TODAY)
      for (const exercise of picked) {
        await addSessionExercise(session.id, exercise)
      }
      await loadPlan(false)
      if (picked.length < PUSH_MORE_STEP) {
        toast(
          `Added ${picked.length} more — that's every matching move in your menu`,
          "info",
        )
      } else {
        toast(`${picked.length} more moves added for today`)
      }
    })
  }

  async function handleAdjust(kind: AdjustmentKind) {
    if (!requireUser() || !planDay) return
    await runPlanAction(
      `adjust:${kind}`,
      "Could not adjust this session",
      async () => {
        const session = planDay.session ?? (await ensureWorkoutSession(TODAY))
        const result = planAdjustment({
          kind,
          focusKey: planDay.focus_key,
          items: planDay.items,
          menu: workoutMenu,
          usage: workoutWeek?.usage ?? {},
          sessionDate: TODAY,
          durationMin: session.duration_min,
        })
        if (!result.changed) {
          toast(result.message, "info")
          return
        }
        await applyWorkoutAdjustment(session.id, result)
        await loadPlan(false)
        toast(result.message)
      },
    )
  }

  async function openFinish() {
    if (!requireUser()) return
    const session = planDay?.session
    if (!session) return
    await flushAllItemSaves()
    setFinishFeel("")
    setFinishDuration(String(session.duration_min || 30))
    setFinishNotes("")
    setFinishError(null)
    setFinishOpen(true)
  }

  async function handleFinish() {
    if (!requireUser() || !planDay?.session) return
    const minutes = Number(finishDuration)
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) {
      setFinishError("Enter minutes between 1 and 600.")
      return
    }
    setFinishError(null)
    setCompleting(true)
    try {
      await flushAllItemSaves()
      await completeWorkoutSession(planDay.session.id, {
        feel: finishFeel || null,
        durationMin: minutes,
        notes: finishNotes.trim() || null,
      })
      setFinishOpen(false)
      await Promise.all([loadPlan(false), load()])
      toast("Workout logged to your activity journal")
    } catch (err) {
      console.error("completeWorkoutSession:", err)
      setFinishError(
        messageOf(err, "Could not log this workout. Please try again."),
      )
    } finally {
      setCompleting(false)
    }
  }

  // ── Derived ───────────────────────────────────────────────────────
  const durationMin = Number(form.durationMin)
  const estimate = useMemo(
    () =>
      estimateCalories({
        name: form.name.trim() || null,
        category: form.category,
        intensity: form.effort,
        durationMin: Number.isFinite(durationMin) ? durationMin : 0,
        weightKg: profile?.weight_kg ?? null,
      }),
    [form.name, form.category, form.effort, durationMin, profile],
  )

  const recent = useMemo(() => {
    const merged = userId ? activities : [...previewActivities, ...activities]
    return [...merged].sort((a, b) =>
      a.date === b.date
        ? b.id.localeCompare(a.id)
        : b.date.localeCompare(a.date),
    )
  }, [activities, previewActivities, userId])

  const futureDate = form.date > TODAY

  function renderTodayPlan() {
    if (planLoading && !workoutWeek) {
      return (
        <Card>
          <CardSkeleton rows={5} />
        </Card>
      )
    }

    if (planError) {
      return (
        <Card>
          <ErrorState message={planError} onRetry={() => void loadPlan(true)} />
        </Card>
      )
    }

    if (!planDay) {
      return (
        <Card>
          <CardHead
            title="Today's plan"
            icon={<Dumbbell size={16} className="text-primary" />}
            action={
              <button
                type="button"
                onClick={() => navigate("/plan?tab=workouts")}
                className="text-sm font-medium text-primary hover:underline"
              >
                Open plan
              </button>
            }
          />
          <EmptyState
            compact
            icon={<Dumbbell size={20} />}
            title="Nothing planned for today"
            description="Set up your weekly split in Plan → Workouts and today's session will show up here."
            action={
              <Button
                size="sm"
                onClick={() => navigate("/plan?tab=workouts&ai=1")}
              >
                <Sparkles size={14} />
                Build with AI
              </Button>
            }
            secondaryAction={
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("/plan?tab=workouts")}
              >
                Open plan
              </Button>
            }
          />
        </Card>
      )
    }

    const focus = planDay.focus_key
    const FocusIcon = WORKOUT_FOCUS_ICONS[focus]
    const status = planDay.session?.status ?? null
    const items = [...planDay.items].sort((a, b) => a.position - b.position)
    const session = planDay.session

    if (status === "completed" && session) {
      const equipment = summarizeEquipment(
        items.flatMap((item) => (item.exercise ? [item.exercise] : [])),
      )
      return (
        <Card>
          <CardHead
            title={`${WORKOUT_FOCUS_LABELS[focus]} · Today`}
            icon={<FocusIcon size={16} className="text-primary" />}
            action={
              <Badge tone="sage">
                <Check size={11} />
                Done
              </Badge>
            }
          />
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Clock size={13} />
              {session.duration_min} min
            </span>
            <span>
              · {items.length} move{items.length === 1 ? "" : "s"}
            </span>
            {equipment && <span>· {equipment}</span>}
            {session.feel && (
              <span>
                · felt {FEEL_META[session.feel].emoji}{" "}
                {FEEL_META[session.feel].label}
              </span>
            )}
          </p>
          {session.notes && (
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              “{session.notes}”
            </p>
          )}
          {items.length > 0 && (
            <ul className="mt-4 space-y-1.5">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage text-secondary-foreground">
                    <Check size={11} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.exercise?.name ?? "Move no longer in menu"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {item.sets} × {item.reps}
                      {item.weight_kg != null && item.weight_kg > 0
                        ? ` @ ${formatWeightKg(item.weight_kg)} kg`
                        : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4">
            <InlineNote tone="sage" icon={<Check size={14} />}>
              Logged to your activity journal — find it under Recent activities.
            </InlineNote>
          </div>
        </Card>
      )
    }

    if (status === "skipped") {
      return (
        <Card>
          <CardHead
            title={`${WORKOUT_FOCUS_LABELS[focus]} · Today`}
            icon={<FocusIcon size={16} className="text-primary" />}
            action={<Badge tone="neutral">Skipped</Badge>}
          />
          <div className="rounded-xl border border-dashed border-border bg-background/60 px-4 py-5">
            <p className="text-sm font-medium text-foreground">Skipped today</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              No sweat — your split still follows {TODAY_WEEKDAY}s. Adjust it in
              your plan if you want to move things around.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => navigate("/plan?tab=workouts")}
            >
              Open plan
            </Button>
          </div>
        </Card>
      )
    }

    if (planDay.is_rest_day) {
      return (
        <Card>
          <CardHead
            title={`${WORKOUT_FOCUS_LABELS.rest} · Today`}
            icon={<FocusIcon size={16} className="text-primary" />}
          />
          <div className="rounded-xl border border-dashed border-border bg-background/60 px-4 py-5">
            <p className="text-sm font-medium text-foreground">
              No workout planned today
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Recovery is part of the plan. Stretch, hydrate, or keep it light
              with a walk.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() =>
                navigate(
                  `/activity?tab=quick&category=cardio&name=Walk&duration=15&date=${TODAY}`,
                )
              }
            >
              <Plus size={14} />
              Log a light walk
            </Button>
          </div>
        </Card>
      )
    }

    const duration = session?.duration_min ?? 30
    const equipment = summarizeEquipment(
      items.flatMap((item) => (item.exercise ? [item.exercise] : [])),
    )

    return (
      <Card>
        <CardHead
          title={`${WORKOUT_FOCUS_LABELS[focus]} · Today`}
          icon={<FocusIcon size={16} className="text-primary" />}
          action={<Badge tone="blue">Planned</Badge>}
        />

        {items.length === 0 ? (
          <>
            <EmptyState
              compact
              icon={<Dumbbell size={20} />}
              title="No moves picked for today yet"
              description="Auto-pick 4, 6 or 8 from your menu, or choose them yourself."
              action={
                <AutoPickControl
                  count={autoPickCount}
                  onCountChange={setAutoPickCount}
                  onAutoPick={() => void handleAutoPick(autoPickCount)}
                  loading={planBusy === "auto"}
                  disabled={planBusy !== null && planBusy !== "auto"}
                />
              }
              secondaryAction={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (requireUser()) setPickerOpen(true)
                  }}
                  disabled={planBusy !== null}
                >
                  <Plus size={14} />
                  Pick from menu
                </Button>
              }
            />
            <p className="pb-2 text-center text-xs text-muted-foreground">
              Want a fresh plan?{" "}
              <button
                type="button"
                onClick={() => navigate("/plan?tab=workouts&ai=1")}
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                <Sparkles size={12} />
                Build with AI
              </button>
            </p>
          </>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Tick each move as you finish it — sets, reps and weight are
                editable.
              </p>
              <button
                type="button"
                onClick={() => navigate("/plan?tab=workouts")}
                className="text-xs font-medium text-primary hover:underline"
              >
                Edit in plan
              </button>
            </div>

            <ul className="space-y-2">
              {items.map((item) => (
                <PlanItemRow
                  key={item.id}
                  item={item}
                  disabled={!userId || planBusy !== null}
                  busy={planBusy === `item:${item.id}`}
                  onToggle={() => void handleToggleItem(item)}
                  onUpdate={(changes) =>
                    void handleUpdateItem(item.id, changes)
                  }
                  onFlush={() => handleFlushItem(item.id)}
                />
              ))}
            </ul>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2.5">
              <p className="text-xs text-muted-foreground">
                Want to push more? Add {PUSH_MORE_STEP} extra moves from your
                menu.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handlePushMore()}
                loading={planBusy === "more"}
                disabled={planBusy !== null && planBusy !== "more"}
              >
                <Plus size={14} />
                Push more +{PUSH_MORE_STEP}
              </Button>
            </div>

            <div className="mt-4 border-t border-border pt-3">
              <p className="text-[11px] font-medium text-muted-foreground">
                Short on energy or time?
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {ADJUSTMENT_KINDS.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => void handleAdjust(kind)}
                    disabled={planBusy !== null}
                    className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    {planBusy === `adjust:${kind}`
                      ? "Adjusting…"
                      : ADJUSTMENT_LABELS[kind]}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-3 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
              <Clock size={11} />
              <span>
                {duration} min · {items.length} move
                {items.length === 1 ? "" : "s"}
                {equipment ? ` · ${equipment}` : ""}
              </span>
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                onClick={() => void openFinish()}
                disabled={planBusy !== null}
              >
                <CheckCheck size={16} />
                Finish &amp; log
              </Button>
              <span className="text-xs leading-relaxed text-muted-foreground">
                Adds one workout to your Activity journal — nothing logged
                twice.
              </span>
            </div>
          </>
        )}
      </Card>
    )
  }

  return (
    <PageContainer>
      <PageHeader
        title="Activity"
        subtitle={
          tab === "plan"
            ? "Your workout for today — tick moves off, adjust if needed, then finish and log."
            : "Pick a category, how long, and how it felt — done."
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/progress")}
          >
            See progress
            <ArrowRight size={14} />
          </Button>
        }
      >
        <SegmentedControl<ActivityTab>
          items={[
            {
              id: "plan",
              label: "Today's Plan",
              icon: <ClipboardList size={14} />,
            },
            {
              id: "quick",
              label: "Quick Log",
              icon: <Plus size={14} />,
            },
          ]}
          value={tab}
          onChange={changeTab}
        />
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* ── Form ─────────────────────────────────────────────────── */}
        <div className="lg:col-span-3">
          {tab === "plan" ? (
            renderTodayPlan()
          ) : (
            <Card>
              <CardHead
                title="Activity details"
                icon={<Dumbbell size={16} className="text-success" />}
                action={
                  !userId ? (
                    <Badge tone="sand">Preview mode</Badge>
                  ) : futureDate ? (
                    <Badge tone="blue">Planned</Badge>
                  ) : (
                    <Badge tone="sage">Completed</Badge>
                  )
                }
              />

              <UniversalActivityForm
                value={form}
                errors={errors}
                onChange={patch}
                onSubmit={handleSave}
                saving={saving}
                submitLabel={
                  form.share ? "Save & share activity" : "Save activity"
                }
                showShare={FEATURES.communitySharing}
                footer={<CalorieEstimateCard result={estimate} />}
              />
            </Card>
          )}
        </div>

        {/* ── Recent + privacy ─────────────────────────────────────── */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHead
              title="Recent activities"
              icon={<CalendarDays size={16} className="text-primary" />}
              action={
                recent.length > 0 ? (
                  <Badge tone="neutral">{recent.length}</Badge>
                ) : null
              }
            />

            {loading ? (
              <CardSkeleton rows={3} />
            ) : loadError ? (
              <ErrorState message={loadError} onRetry={load} />
            ) : recent.length === 0 ? (
              <EmptyState
                compact
                icon={<Dumbbell size={20} />}
                title="Nothing logged yet"
                description="Your saved sessions show up here — private unless you choose to share."
              />
            ) : (
              <ul className="space-y-2">
                {recent.slice(0, 8).map((activity) => {
                  const Icon = ACTIVITY_ICONS[activity.activity_type]
                  return (
                    <li
                      key={activity.id}
                      className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sage text-secondary-foreground">
                        <Icon size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {activityDisplayLabel(activity)}
                          {activity.feel ? (
                            <span
                              aria-hidden="true"
                              className="ml-1.5"
                              title={FEEL_META[activity.feel].label}
                            >
                              {FEEL_META[activity.feel].emoji}
                            </span>
                          ) : null}
                        </p>
                        <p className="tabular truncate text-xs text-muted-foreground">
                          {activity.duration_min} min · {activity.date}
                          {activity.scheduled_time
                            ? ` · ${activity.scheduled_time}`
                            : ""}
                        </p>
                      </div>
                      {activity.shared_at ? (
                        <Badge tone="blue">Shared</Badge>
                      ) : (
                        <Badge tone="neutral">Private</Badge>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(activity)}
                        aria-label={`Delete ${activityDisplayLabel(activity)}`}
                        className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-error"
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <InlineNote tone="sage" icon={<Lock size={14} />}>
            <span className="font-medium">Private by default. </span>
            Nothing is published automatically — your description, effort and
            how you felt stay on this record unless you tick “Share this
            activity”.
          </InlineNote>

          {!userId && (
            <InlineNote tone="sand" icon={<Lock size={13} />}>
              You&apos;re viewing sample data.{" "}
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="font-medium underline underline-offset-2"
              >
                Sign in
              </button>{" "}
              to save activities to your account and share them with friends.
            </InlineNote>
          )}
        </div>
      </div>

      {planDay && planDay.focus_key !== "rest" && (
        <ExercisePickerModal
          open={pickerOpen}
          onClose={() => {
            if (planBusy !== "pick") setPickerOpen(false)
          }}
          focusKey={planDay.focus_key}
          menu={workoutMenu}
          alreadyIds={planDay.items.map((item) => item.exercise_id)}
          dayLabel={TODAY_WEEKDAY}
          busy={planBusy === "pick"}
          onPick={(exercises) => handlePick(exercises)}
          onOpenLibrary={() => {
            setPickerOpen(false)
            navigate("/plan?tab=workouts")
          }}
        />
      )}

      <Modal
        open={finishOpen}
        onClose={() => {
          if (!completing) setFinishOpen(false)
        }}
        title="Finish & log"
        description={
          planDay
            ? `${WORKOUT_FOCUS_LABELS[planDay.focus_key]} · ${TODAY_WEEKDAY}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          {finishError && (
            <InlineNote tone="warning" icon={<AlertCircle size={15} />}>
              {finishError}
            </InlineNote>
          )}

          <div>
            <p className={fieldLabelCls}>
              How did it feel?{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </p>
            <div
              role="radiogroup"
              aria-label="How did it feel?"
              className="grid grid-cols-5 gap-2"
            >
              {FEELS.map((feel) => {
                const meta = FEEL_META[feel]
                const active = finishFeel === feel
                return (
                  <button
                    key={feel}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setFinishFeel(active ? "" : feel)}
                    disabled={completing}
                    className={`rounded-xl border px-1 py-2 text-center transition-colors disabled:opacity-60 ${
                      active
                        ? "border-primary bg-sage ring-1 ring-primary"
                        : "border-border bg-background hover:text-foreground"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="block text-lg leading-none"
                    >
                      {meta.emoji}
                    </span>
                    <span className="mt-1 block text-[11px] font-medium text-foreground">
                      {meta.label}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label htmlFor="finish-duration" className={fieldLabelCls}>
              How long did it take?
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="finish-duration"
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                step={1}
                value={finishDuration}
                onChange={(e) => setFinishDuration(e.target.value)}
                disabled={completing}
                className={`${modalFieldCls} tabular w-24`}
              />
              <span className="text-xs text-muted-foreground">minutes</span>
              <div className="ml-auto flex flex-wrap gap-1.5">
                {[15, 30, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setFinishDuration(String(mins))}
                    disabled={completing}
                    className={`tabular rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-60 ${
                      finishDuration.trim() === String(mins)
                        ? "border-primary bg-sage text-accent"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="finish-notes" className={fieldLabelCls}>
              Notes{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <textarea
              id="finish-notes"
              rows={2}
              maxLength={280}
              value={finishNotes}
              onChange={(e) => setFinishNotes(e.target.value)}
              disabled={completing}
              placeholder="How it went — anything to remember."
              className={`${modalFieldCls} resize-none leading-relaxed`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              onClick={() => setFinishOpen(false)}
              disabled={completing}
            >
              Cancel
            </Button>
            <Button onClick={() => void handleFinish()} loading={completing}>
              <CheckCheck size={15} />
              Finish &amp; log
            </Button>
          </div>
        </div>
      </Modal>
    </PageContainer>
  )
}
