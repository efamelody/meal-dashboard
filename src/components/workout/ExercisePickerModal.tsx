import { useEffect, useMemo, useState } from "react"
import { Check, Dumbbell, Plus } from "lucide-react"
import {
  EXERCISE_EQUIPMENT_LABELS,
  FOCUS_RULES,
  WORKOUT_FOCUS_LABELS,
} from "../../lib/workoutMeta"
import type { Exercise, WorkoutFocusKey } from "../../lib/types"
import { Badge, Button, EmptyState, Modal } from "../ui"

interface ExercisePickerModalProps {
  open: boolean
  onClose: () => void
  focusKey: WorkoutFocusKey
  menu: Exercise[]
  alreadyIds: string[]
  dayLabel: string
  busy?: boolean
  onPick: (exercises: Exercise[]) => void | Promise<void>
  onOpenLibrary: () => void
}

export default function ExercisePickerModal({
  open,
  onClose,
  focusKey,
  menu,
  alreadyIds,
  dayLabel,
  busy = false,
  onPick,
  onOpenLibrary,
}: ExercisePickerModalProps) {
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    if (open) setSelected([])
  }, [open, focusKey])

  const already = useMemo(() => new Set(alreadyIds), [alreadyIds])
  const rule = FOCUS_RULES[focusKey]

  const eligible = useMemo(() => {
    if (!rule) return []
    const list: Exercise[] = []
    for (const category of rule.categories) {
      const items = menu
        .filter((exercise) => exercise.category === category)
        .sort((a, b) => a.name.localeCompare(b.name))
      list.push(...items)
    }
    return list
  }, [menu, rule])

  const chosen = eligible.filter(
    (exercise) => selected.includes(exercise.id) && !already.has(exercise.id),
  )

  function toggle(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id],
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pick from my menu"
      description={`${WORKOUT_FOCUS_LABELS[focusKey]} moves for ${dayLabel}`}
      maxWidth="max-w-md"
    >
      {eligible.length === 0 ? (
        <EmptyState
          compact
          icon={<Dumbbell size={20} />}
          title="No matching moves yet"
          description={`None of your menu moves suit ${WORKOUT_FOCUS_LABELS[focusKey]} yet. Add one to your menu, or change this day's focus.`}
          action={
            <Button size="sm" onClick={onOpenLibrary}>
              <Plus size={14} />
              Open my menu
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Choose one or more — they&apos;re added with their default sets
              and reps.
            </p>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="shrink-0 text-xs font-medium text-primary hover:underline"
            >
              Open my menu
            </button>
          </div>

          <ul className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-0.5">
            {eligible.map((exercise) => {
              const inSession = already.has(exercise.id)
              const isSelected = selected.includes(exercise.id)
              return (
                <li key={exercise.id}>
                  <button
                    type="button"
                    disabled={inSession || busy}
                    aria-pressed={isSelected}
                    onClick={() => toggle(exercise.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed ${
                      inSession
                        ? "border-border bg-background opacity-55"
                        : isSelected
                          ? "border-primary bg-sage ring-1 ring-primary"
                          : "border-border bg-background hover:bg-muted"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-transparent"
                      }`}
                    >
                      <Check size={12} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {exercise.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {EXERCISE_EQUIPMENT_LABELS[exercise.equipment]} ·{" "}
                        {exercise.default_sets} × {exercise.default_reps}
                      </span>
                    </span>
                    {inSession && <Badge tone="neutral">In session</Badge>}
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={() => void onPick(chosen)}
              loading={busy}
              disabled={chosen.length === 0}
            >
              <Plus size={14} />
              {chosen.length === 0
                ? "Add moves"
                : `Add ${chosen.length} move${chosen.length === 1 ? "" : "s"}`}
            </Button>
          </div>
        </>
      )}
    </Modal>
  )
}
