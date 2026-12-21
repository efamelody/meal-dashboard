import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  Check,
  ChevronLeft,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react"
import { useToast } from "../Toast"
import { Button, InlineNote, Modal, SegmentedControl } from "../ui"
import RepsStepper from "./RepsStepper"
import {
  applyGeneratedWorkoutPlan,
  type AppliedWorkoutPlanSummary,
} from "../../lib/db"
import { generateWorkoutPlan } from "../../lib/gemini"
import {
  AUTO_PICK_COUNTS,
  DEFAULT_AUTO_PICK_COUNT,
  type AutoPickCount,
} from "../../lib/workoutPlan"
import {
  EXERCISE_CATEGORY_LABELS,
  EXERCISE_EQUIPMENT_LABELS,
  WORKOUT_FOCUS_ICONS,
  WORKOUT_FOCUS_SHORT_LABELS,
  WORKOUT_FOCUS_TONES,
} from "../../lib/workoutMeta"
import {
  WORKOUT_AI_DAY_OPTIONS,
  WORKOUT_AI_EQUIPMENT_OPTIONS,
  WORKOUT_AI_EXPERIENCE_LABELS,
  WORKOUT_AI_EXPERIENCES,
  WORKOUT_AI_MINUTE_OPTIONS,
  type GeneratedWorkoutPlan,
  type WorkoutAiAnswers,
  type WorkoutAiDays,
  type WorkoutAiExperience,
  type WorkoutAiMinutes,
} from "../../lib/workoutAi"
import type {
  Exercise,
  ExerciseEquipment,
  UserProfile,
} from "../../lib/types"

const GOAL_IDEAS = [
  "Get stronger",
  "Lose weight and feel fitter",
  "Build stamina",
  "Tone up",
  "Pilates & core strength",
  "Move better with less aches",
]

const EXPERIENCE_HINTS: Record<WorkoutAiExperience, string> = {
  new: "New to exercise, or coming back after a break.",
  some: "Comfortable with the basics and ready to build.",
  confident: "Training regularly and ready for more volume.",
}

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

const labelCls = "mb-1.5 block text-[13px] font-medium text-foreground"
const fieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring"
const chipCls =
  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50"

type Phase = "form" | "generating" | "preview"

interface WorkoutAiModalProps {
  open: boolean
  onClose: () => void
  signedIn: boolean
  profile: UserProfile | null
  existingMenu: Exercise[]
  onSignIn: () => void
  onApplied: (summary: AppliedWorkoutPlanSummary) => Promise<void> | void
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function friendlyAiError(error: unknown): string {
  const message = messageOf(error, "")
  if (/API key missing/i.test(message)) {
    return "AI isn't configured yet. Add VITE_GEMINI_API_KEY to your .env and try again."
  }
  if (/429|busy|quota/i.test(message)) {
    return "The AI planner is busy right now. Wait a moment and try again."
  }
  if (/Failed to fetch|NetworkError|All Gemini models failed/i.test(message)) {
    return "Couldn't reach the AI planner. Check your connection and try again."
  }
  if (/incomplete/i.test(message)) {
    return "The plan came back incomplete. Try again — a second pass usually fixes it."
  }
  if (/Gemini request failed/i.test(message)) {
    return "The AI planner had trouble with that request. Try rewording your goal or try again."
  }
  return message || "Could not build a plan. Please try again."
}

export default function WorkoutAiModal({
  open,
  onClose,
  signedIn,
  profile,
  existingMenu,
  onSignIn,
  onApplied,
}: WorkoutAiModalProps) {
  const { toast } = useToast()
  const [phase, setPhase] = useState<Phase>("form")
  const [goal, setGoal] = useState("")
  const [goalError, setGoalError] = useState<string | null>(null)
  const [daysPerWeek, setDaysPerWeek] = useState<WorkoutAiDays>(3)
  const [sessionMinutes, setSessionMinutes] = useState<WorkoutAiMinutes>(30)
  const [movesPerSession, setMovesPerSession] = useState<AutoPickCount>(
    DEFAULT_AUTO_PICK_COUNT,
  )
  const [equipment, setEquipment] = useState<ExerciseEquipment[]>([])
  const [experience, setExperience] = useState<WorkoutAiExperience>("some")
  const [avoid, setAvoid] = useState("")
  const [useProfileContext, setUseProfileContext] = useState(false)
  const [plan, setPlan] = useState<GeneratedWorkoutPlan | null>(null)
  const [answersUsed, setAnswersUsed] = useState<WorkoutAiAnswers | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    if (!open) return
    setPhase("form")
    setGoal("")
    setGoalError(null)
    setDaysPerWeek(3)
    setSessionMinutes(30)
    setMovesPerSession(DEFAULT_AUTO_PICK_COUNT)
    setEquipment([])
    setExperience("some")
    setAvoid("")
    setUseProfileContext(Boolean(profile))
    setPlan(null)
    setAnswersUsed(null)
    setError(null)
    setApplyError(null)
    setApplying(false)
  }, [open])

  useEffect(() => {
    if (open && profile) setUseProfileContext(true)
  }, [open, profile])

  const existingByName = useMemo(() => {
    const map = new Map<string, Exercise>()
    for (const exercise of existingMenu) {
      map.set(exercise.name.trim().toLowerCase(), exercise)
    }
    return map
  }, [existingMenu])

  function toggleEquipment(id: ExerciseEquipment) {
    setEquipment((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  function buildAnswers(): WorkoutAiAnswers | null {
    const trimmed = goal.trim()
    if (!trimmed) {
      setGoalError("Tell us what you're working toward.")
      return null
    }
    if (trimmed.length < 3) {
      setGoalError("Add a little more detail to your goal.")
      return null
    }
    setGoalError(null)
    const includeProfile = useProfileContext && Boolean(profile) && signedIn
    return {
      goal: trimmed,
      daysPerWeek,
      sessionMinutes,
      movesPerSession,
      equipment,
      experience,
      avoid: avoid.trim(),
      profileContext: includeProfile,
      profile: includeProfile ? profile : null,
    }
  }

  async function generateFromAnswers(
    answers: WorkoutAiAnswers,
    fallbackPhase: Phase,
  ) {
    setError(null)
    setApplyError(null)
    setPhase("generating")
    try {
      const generated = await generateWorkoutPlan(answers)
      setPlan(generated)
      setAnswersUsed(answers)
      setPhase("preview")
    } catch (err) {
      console.error("generateWorkoutPlan:", err)
      setError(friendlyAiError(err))
      setPhase(fallbackPhase)
    }
  }

  function handleSubmit() {
    const answers = buildAnswers()
    if (!answers) return
    void generateFromAnswers(answers, "form")
  }

  function handleTryAgain() {
    if (!answersUsed) {
      handleSubmit()
      return
    }
    void generateFromAnswers(answersUsed, "preview")
  }

  function handleEditAnswers() {
    setError(null)
    setApplyError(null)
    setPhase("form")
  }

  function updateMenuReps(name: string, next: string) {
    setPlan((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        menu: prev.menu.map((exercise) =>
          exercise.name === name ? { ...exercise, reps: next } : exercise,
        ),
      }
    })
  }

  async function handleApply() {
    if (!plan || !answersUsed) return
    if (!signedIn) {
      onSignIn()
      return
    }
    setApplyError(null)
    setApplying(true)
    try {
      const summary = await applyGeneratedWorkoutPlan(plan, {
        sessionMinutes: answersUsed.sessionMinutes,
      })
      await onApplied(summary)
      onClose()
    } catch (err) {
      console.error("applyGeneratedWorkoutPlan:", err)
      const message = messageOf(err, "Could not apply this plan. Please try again.")
      setApplyError(message)
      toast(message, "error")
    } finally {
      setApplying(false)
    }
  }

  const busy = phase === "generating" || applying
  const title =
    phase === "preview"
      ? "Your AI plan"
      : phase === "generating"
        ? "Building your week"
        : "Build a plan with AI"
  const description =
    phase === "preview"
      ? "Check the week, fine-tune starting reps, then apply it."
      : phase === "generating"
        ? "Shaping your split and matching moves to your goal."
        : "Tell us your goal and what you have — we'll shape a week and a move menu."

  return (
    <Modal
      open={open}
      onClose={() => {
        if (busy) return
        onClose()
      }}
      title={title}
      description={description}
      maxWidth={phase === "preview" ? "max-w-2xl" : "max-w-xl"}
      closeOnBackdrop={!busy}
    >
      {!signedIn ? (
        <div className="py-4 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-sage text-secondary-foreground">
            <Sparkles size={19} />
          </div>
          <p className="text-sm font-semibold text-foreground">
            Sign in to build a plan
          </p>
          <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
            Your plan is saved to your account so it can shape your split and
            prefill this week's workouts.
          </p>
          <Button className="mt-4" onClick={onSignIn}>
            Sign in to continue
          </Button>
        </div>
      ) : phase === "generating" ? (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="flex items-center gap-3 rounded-xl border border-[#d4e0ed] bg-blue-soft/70 px-4 py-3 text-[#3f5b78]">
            <Sparkles size={18} className="shrink-0 animate-pulse" />
            <div>
              <p className="text-sm font-medium">Building your week…</p>
              <p className="text-xs opacity-80">
                This usually takes a few seconds.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 7 }, (_, index) => (
              <div
                key={index}
                className="h-20 animate-pulse rounded-xl bg-muted"
              />
            ))}
          </div>
          <div className="space-y-2">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="h-12 animate-pulse rounded-xl bg-muted"
              />
            ))}
          </div>
        </div>
      ) : phase === "preview" && plan && answersUsed ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sage text-secondary-foreground">
              <Sparkles size={15} />
            </span>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-foreground">
                {plan.title}
              </h4>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {plan.rationale}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Your week
            </p>
            <div className="grid grid-cols-7 gap-1.5">
              {plan.days.map((day) => {
                const Icon = WORKOUT_FOCUS_ICONS[day.focus_key]
                return (
                  <div
                    key={day.weekdayIndex}
                    className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background px-1 py-2 text-center"
                    title={`${day.day}: ${WORKOUT_FOCUS_SHORT_LABELS[day.focus_key]}`}
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {DAY_SHORT[day.weekdayIndex]}
                    </span>
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full ${WORKOUT_FOCUS_TONES[day.focus_key]}`}
                    >
                      <Icon size={14} />
                    </span>
                    <span className="w-full truncate text-[10px] font-medium text-foreground">
                      {WORKOUT_FOCUS_SHORT_LABELS[day.focus_key]}
                    </span>
                    <span className="text-[9px] text-muted-foreground">
                      {day.focus_key === "rest"
                        ? "Rest"
                        : `${answersUsed.sessionMinutes} min`}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background px-3 py-2.5">
            <ul className="space-y-1.5">
              {plan.days.map((day) => (
                <li key={day.weekdayIndex} className="flex gap-2 text-xs">
                  <span className="w-8 shrink-0 font-semibold text-foreground">
                    {DAY_SHORT[day.weekdayIndex]}
                  </span>
                  <span className="w-24 shrink-0 text-muted-foreground">
                    {WORKOUT_FOCUS_SHORT_LABELS[day.focus_key]}
                  </span>
                  <span className="min-w-0 flex-1 leading-relaxed text-foreground">
                    {day.focus_key === "rest"
                      ? "Rest and recover"
                      : day.moves.join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Your move menu · {plan.menu.length}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Set starting reps with − / +
              </p>
            </div>
            <ul className="max-h-[38vh] space-y-2 overflow-y-auto pr-0.5">
              {plan.menu.map((exercise) => {
                const existing = existingByName.get(
                  exercise.name.trim().toLowerCase(),
                )
                const reps = existing ? existing.default_reps : exercise.reps
                const sets = existing ? existing.default_sets : exercise.sets
                return (
                  <li
                    key={exercise.name}
                    className="flex flex-col gap-2 rounded-xl border border-border bg-background px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                        <span className="break-words">{exercise.name}</span>
                        {existing && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            In menu
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {EXERCISE_CATEGORY_LABELS[exercise.category]} ·{" "}
                        {EXERCISE_EQUIPMENT_LABELS[exercise.equipment]} · {sets}{" "}
                        set{sets === 1 ? "" : "s"}
                        {existing ? " · keeps your current defaults" : ""}
                      </p>
                      {exercise.notes && (
                        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                          {exercise.notes}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Starting reps
                      </span>
                      <RepsStepper
                        value={reps}
                        onChange={(next) =>
                          updateMenuReps(exercise.name, next)
                        }
                        disabled={Boolean(existing) || applying}
                        ariaLabel={`${exercise.name} starting reps`}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          {error && (
            <InlineNote tone="warning" icon={<AlertCircle size={15} />}>
              {error}
            </InlineNote>
          )}
          {applyError && (
            <InlineNote tone="warning" icon={<AlertCircle size={15} />}>
              {applyError}
            </InlineNote>
          )}

          <InlineNote tone="sand" icon={<AlertCircle size={15} />}>
            Applying replaces your weekly split and clears planned picks from
            today onward. Existing menu moves stay, and completed or skipped
            days are kept.
          </InlineNote>

          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <ShieldAlert size={13} className="mt-0.5 shrink-0" />
            <span>
              AI suggestions are general guidance, not medical advice. Skip
              anything that hurts or feels wrong.
            </span>
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleEditAnswers}
                disabled={applying}
              >
                <ChevronLeft size={15} />
                Edit answers
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleTryAgain}
                disabled={applying}
              >
                <RefreshCw size={13} />
                Try again
              </Button>
            </div>
            <Button onClick={() => void handleApply()} loading={applying}>
              <Check size={15} />
              Apply plan
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {error && (
            <InlineNote tone="warning" icon={<AlertCircle size={15} />}>
              {error}
            </InlineNote>
          )}

          <div>
            <label htmlFor="ai-goal" className={labelCls}>
              What's your main goal?
            </label>
            <textarea
              id="ai-goal"
              rows={2}
              maxLength={200}
              value={goal}
              onChange={(event) => {
                setGoal(event.target.value)
                if (goalError) setGoalError(null)
              }}
              placeholder="e.g. Get stronger and build stamina for weekend hikes"
              aria-invalid={Boolean(goalError)}
              className={`${fieldCls} resize-none`}
            />
            {goalError && (
              <p role="alert" className="mt-1.5 text-xs text-error">
                {goalError}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {GOAL_IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => {
                    setGoal(idea)
                    setGoalError(null)
                  }}
                  className={`${chipCls} border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground`}
                >
                  {idea}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <span className={labelCls}>Days per week</span>
              <SegmentedControl
                items={WORKOUT_AI_DAY_OPTIONS.map((value) => ({
                  id: String(value),
                  label: String(value),
                }))}
                value={String(daysPerWeek)}
                onChange={(id) =>
                  setDaysPerWeek(Number(id) as WorkoutAiDays)
                }
                size="sm"
                className="w-full"
              />
            </div>
            <div>
              <span className={labelCls}>Minutes / session</span>
              <SegmentedControl
                items={WORKOUT_AI_MINUTE_OPTIONS.map((value) => ({
                  id: String(value),
                  label: String(value),
                }))}
                value={String(sessionMinutes)}
                onChange={(id) =>
                  setSessionMinutes(Number(id) as WorkoutAiMinutes)
                }
                size="sm"
                className="w-full"
              />
            </div>
            <div>
              <span className={labelCls}>Moves / session</span>
              <SegmentedControl
                items={AUTO_PICK_COUNTS.map((value) => ({
                  id: String(value),
                  label: String(value),
                }))}
                value={String(movesPerSession)}
                onChange={(id) =>
                  setMovesPerSession(Number(id) as AutoPickCount)
                }
                size="sm"
                className="w-full"
              />
            </div>
          </div>

          <div>
            <span className={labelCls}>What do you have available?</span>
            <div className="flex flex-wrap gap-1.5">
              <span className={`${chipCls} border-primary bg-primary text-primary-foreground`}>
                Bodyweight
              </span>
              {WORKOUT_AI_EQUIPMENT_OPTIONS.map((id) => {
                const active = equipment.includes(id)
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleEquipment(id)}
                    className={`${chipCls} ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {EXERCISE_EQUIPMENT_LABELS[id]}
                  </button>
                )
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Bodyweight is always included. Pick any equipment you can use.
            </p>
          </div>

          <div>
            <span className={labelCls}>Experience</span>
            <SegmentedControl
              items={WORKOUT_AI_EXPERIENCES.map((id) => ({
                id,
                label: WORKOUT_AI_EXPERIENCE_LABELS[id],
              }))}
              value={experience}
              onChange={(id) => setExperience(id as WorkoutAiExperience)}
              size="sm"
              className="w-full"
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {EXPERIENCE_HINTS[experience]}
            </p>
          </div>

          <div>
            <label htmlFor="ai-avoid" className={labelCls}>
              Anything to avoid?{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <input
              id="ai-avoid"
              autoComplete="off"
              maxLength={140}
              value={avoid}
              onChange={(event) => setAvoid(event.target.value)}
              placeholder="e.g. bad knees, no jumping, lower-back twinges"
              className={fieldCls}
            />
          </div>

          {profile ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5">
              <input
                type="checkbox"
                checked={useProfileContext}
                onChange={(event) =>
                  setUseProfileContext(event.target.checked)
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block text-[13px] font-medium text-foreground">
                  Use my height, weight & activity level as light context
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                  Your goal stays in charge. We never mention body numbers in
                  the plan.
                </span>
              </span>
            </label>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Add your height, weight and activity level in Profile to include
              optional body context.
            </p>
          )}

          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <ShieldAlert size={13} className="mt-0.5 shrink-0" />
            <span>
              AI suggestions are general guidance, not medical advice. Skip
              anything that hurts or feels wrong.
            </span>
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSubmit}>
              <Sparkles size={14} />
              Build my plan
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
