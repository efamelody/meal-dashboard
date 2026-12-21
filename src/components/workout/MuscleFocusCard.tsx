import { useMemo } from "react"
import { Moon, PersonStanding, Plus } from "lucide-react"
import { parseISODate } from "../../lib/dates"
import { WORKOUT_FOCUS_LABELS } from "../../lib/workoutMeta"
import {
  getDayMuscleFocus,
  MUSCLE_GROUP_LABELS,
} from "../../lib/workoutMuscles"
import type { ISODate, WorkoutDayView } from "../../lib/types"
import MuscleBodyMap from "./MuscleBodyMap"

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

interface MuscleFocusCardProps {
  day: WorkoutDayView
  days: WorkoutDayView[]
  today: ISODate
  onSelectDate: (date: ISODate) => void
}

export default function MuscleFocusCard({
  day,
  days,
  today,
  onSelectDate,
}: MuscleFocusCardProps) {
  const focus = useMemo(() => getDayMuscleFocus(day), [day])
  const isRest = day.is_rest_day || day.focus_key === "rest"
  const hasMoves = day.items.length > 0
  const hasMuscleTargets =
    focus.primary.length > 0 || focus.secondary.length > 0
  const statusLabel =
    day.session?.status === "completed"
      ? " · completed"
      : day.session?.status === "skipped"
        ? " · skipped"
        : ""

  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-border bg-card shadow-sm shadow-black/[0.02]">
      <div className="flex flex-col gap-3 border-b border-border px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sage text-secondary-foreground">
            <PersonStanding size={15} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">
              Muscle focus
            </h2>
            <p className="truncate text-[11px] text-muted-foreground">
              {weekdayName(day.date)} · {shortDateLabel(day.date)} ·{" "}
              {WORKOUT_FOCUS_LABELS[day.focus_key]}
              {statusLabel}
            </p>
          </div>
        </div>

        <div className="hidden shrink-0 items-center gap-1 overflow-x-auto pb-0.5 lg:flex">
          {days.map((option) => {
            const selected = option.date === day.date
            const isToday = option.date === today
            const date = parseISODate(option.date)
            return (
              <button
                key={option.date}
                type="button"
                onClick={() => onSelectDate(option.date)}
                aria-pressed={selected}
                aria-label={`${weekdayName(option.date)}, ${shortDateLabel(
                  option.date,
                )}: ${WORKOUT_FOCUS_LABELS[option.focus_key]}${
                  isToday ? ", today" : ""
                }`}
                title={`${weekdayName(option.date)} · ${
                  WORKOUT_FOCUS_LABELS[option.focus_key]
                }`}
                className={`flex h-10 min-w-[42px] shrink-0 flex-col items-center justify-center rounded-xl border px-2 transition-colors ${
                  selected
                    ? "border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/25"
                    : "border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                <span className="text-[10px] font-semibold">
                  {shortWeekday(option.date)}
                </span>
                <span
                  className={`tabular text-[10px] ${
                    selected
                      ? "text-primary-foreground/75"
                      : "text-muted-foreground"
                  }`}
                >
                  {date.getDate()}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(262px,300px)_minmax(0,1fr)] sm:items-center lg:p-5">
        <div className="flex items-center justify-center rounded-2xl border border-border/80 bg-[#f3f0e7] px-3 py-3">
          <MuscleBodyMap intensity={focus.intensity} />
        </div>

        <div className="min-w-0">
          {isRest ? (
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Moon size={15} />
              </span>
              <div>
                <p className="text-sm font-medium text-foreground">
                  Rest &amp; recover
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  No muscles are targeted on this day. A light walk or gentle
                  stretch can help you reset.
                </p>
              </div>
            </div>
          ) : !hasMoves ? (
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sand text-[#8a5a38]">
                <Plus size={15} />
              </span>
              <div>
                <p className="text-sm font-medium text-foreground">
                  No moves picked yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Add moves to {weekdayName(day.date)} and this map will show
                  what you are working.
                </p>
              </div>
            </div>
          ) : !hasMuscleTargets ? (
            <div>
              <p className="text-sm font-medium text-foreground">
                No muscle targets to show
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                These moves are no longer in your menu. Re-add them or pick
                replacements to refresh this map.
              </p>
            </div>
          ) : (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Muscle targets
              </p>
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
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">
                  {day.items.length} move{day.items.length === 1 ? "" : "s"}
                </span>{" "}
                planned. Solid areas are the main target; lighter areas support
                the movement.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
