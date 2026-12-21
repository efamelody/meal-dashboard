import { useEffect, useState } from "react"
import { Repeat } from "lucide-react"
import {
  WORKOUT_FOCUSES,
  WORKOUT_FOCUS_ICONS,
  WORKOUT_FOCUS_LABELS,
  WORKOUT_FOCUS_TONES,
} from "../../lib/workoutMeta"
import type { WorkoutFocusKey } from "../../lib/types"
import { Button, Modal } from "../ui"

const FOCUS_DESCRIPTIONS: Record<WorkoutFocusKey, string> = {
  lower_body: "Glutes, legs and hips",
  upper_body: "Back, chest, shoulders and arms",
  core: "Abs and deep core",
  cardio: "Walk, run or cycle — get your heart rate up",
  pilates: "Control, alignment and stability",
  full_body: "A balanced mix of everything",
  cardio_core: "Heart rate plus core",
  rest: "Recover, stretch or take a light walk",
}

interface FocusPickerModalProps {
  open: boolean
  onClose: () => void
  weekdayLabel: string
  current: WorkoutFocusKey
  busy?: boolean
  onApply: (focusKey: WorkoutFocusKey) => void | Promise<void>
}

export default function FocusPickerModal({
  open,
  onClose,
  weekdayLabel,
  current,
  busy = false,
  onApply,
}: FocusPickerModalProps) {
  const [choice, setChoice] = useState<WorkoutFocusKey>(current)

  useEffect(() => {
    if (open) setChoice(current)
  }, [open, current])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change day focus"
      description={`Pick what ${weekdayLabel}s are for.`}
      maxWidth="max-w-md"
    >
      <div className="space-y-1.5" role="radiogroup" aria-label="Day focus">
        {WORKOUT_FOCUSES.map((focus) => {
          const Icon = WORKOUT_FOCUS_ICONS[focus]
          const active = choice === focus
          return (
            <button
              key={focus}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setChoice(focus)}
              disabled={busy}
              className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-60 ${
                active
                  ? "border-primary bg-sage ring-1 ring-primary"
                  : "border-border bg-background hover:bg-muted"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${WORKOUT_FOCUS_TONES[focus]}`}
              >
                <Icon size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">
                  {WORKOUT_FOCUS_LABELS[focus]}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {FOCUS_DESCRIPTIONS[focus]}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                  active ? "border-primary bg-primary" : "border-border"
                }`}
              />
            </button>
          )
        })}
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
        <Repeat size={12} className="mt-0.5 shrink-0" />
        <span>
          <span className="font-medium text-foreground">
            Applies to every {weekdayLabel}.
          </span>{" "}
          Planned days follow it this week; completed workouts keep what you
          actually did.
        </span>
      </p>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={() => void onApply(choice)} loading={busy}>
          Apply to {weekdayLabel}s
        </Button>
      </div>
    </Modal>
  )
}
