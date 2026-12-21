import { useMemo } from "react"
import {
  EXERCISE_CATEGORY_LABELS,
  EXERCISE_EQUIPMENT_LABELS,
} from "../../lib/workoutMeta"
import {
  getWorkoutMuscleFocus,
  MUSCLE_GROUP_LABELS,
} from "../../lib/workoutMuscles"
import type { Exercise } from "../../lib/types"
import { Modal } from "../ui"
import MuscleBodyMap from "./MuscleBodyMap"

interface ExerciseMuscleModalProps {
  open: boolean
  exercise: Exercise | null
  onClose: () => void
}

export default function ExerciseMuscleModal({
  open,
  exercise,
  onClose,
}: ExerciseMuscleModalProps) {
  const focus = useMemo(
    () => (exercise ? getWorkoutMuscleFocus([exercise]) : null),
    [exercise],
  )

  if (!exercise || !focus) return null

  const hasMuscles = focus.primary.length > 0 || focus.secondary.length > 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={exercise.name}
      description={`Muscles worked · ${EXERCISE_CATEGORY_LABELS[exercise.category]} · ${EXERCISE_EQUIPMENT_LABELS[exercise.equipment]}`}
      maxWidth="max-w-2xl"
    >
      {hasMuscles ? (
        <div className="grid gap-4 sm:grid-cols-[minmax(262px,300px)_minmax(0,1fr)] sm:items-center">
          <div className="flex items-center justify-center rounded-2xl border border-border/80 bg-[#f3f0e7] px-3 py-3">
            <MuscleBodyMap intensity={focus.intensity} />
          </div>

          <div className="min-w-0 space-y-4">
            <section>
              <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Primary muscles
              </h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {focus.primary.map((group) => (
                  <span
                    key={group}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sage px-2.5 py-1 text-[11px] font-medium text-secondary-foreground"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    {MUSCLE_GROUP_LABELS[group]}
                  </span>
                ))}
              </div>
            </section>

            <section>
              <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Supporting muscles
              </h4>
              {focus.secondary.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {focus.secondary.map((group) => (
                    <span
                      key={group}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-primary/45" />
                      {MUSCLE_GROUP_LABELS[group]}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  None for this move.
                </p>
              )}
            </section>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Darker areas are the main movers; lighter areas assist.
            </p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No muscle map is available for this move yet.
        </p>
      )}

      {exercise.notes && (
        <p className="mt-4 rounded-xl bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {exercise.notes}
        </p>
      )}

      <p className="mt-4 text-[11px] text-muted-foreground">
        Default: {exercise.default_sets} set
        {exercise.default_sets === 1 ? "" : "s"} · {exercise.default_reps}
      </p>
    </Modal>
  )
}
