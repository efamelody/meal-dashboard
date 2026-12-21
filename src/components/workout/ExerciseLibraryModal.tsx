import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  ChevronLeft,
  Dumbbell,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react"
import type { ExerciseInput } from "../../lib/db"
import {
  EXERCISE_CATEGORIES,
  EXERCISE_CATEGORY_LABELS,
  EXERCISE_EQUIPMENTS,
  EXERCISE_EQUIPMENT_LABELS,
  STARTER_EXERCISES,
} from "../../lib/workoutMeta"
import type {
  Exercise,
  ExerciseCategory,
  ExerciseEquipment,
} from "../../lib/types"
import { Button, ConfirmDialog, EmptyState, InlineNote, Modal } from "../ui"
import RepsStepper from "./RepsStepper"

const fieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring"
const labelCls = "mb-1.5 block text-[13px] font-medium text-foreground"

interface Draft {
  name: string
  category: ExerciseCategory
  equipment: ExerciseEquipment
  sets: string
  reps: string
  notes: string
}

type DraftErrors = Partial<Record<"name" | "sets" | "reps", string>>

const EMPTY_DRAFT: Draft = {
  name: "",
  category: "full_body",
  equipment: "bodyweight",
  sets: "3",
  reps: "10",
  notes: "",
}

function draftFromExercise(exercise: Exercise): Draft {
  return {
    name: exercise.name,
    category: exercise.category,
    equipment: exercise.equipment,
    sets: String(exercise.default_sets),
    reps: exercise.default_reps,
    notes: exercise.notes ?? "",
  }
}

function validateDraft(draft: Draft): DraftErrors {
  const errors: DraftErrors = {}
  const name = draft.name.trim()
  if (!name) errors.name = "Give this move a name."
  else if (name.length > 80) errors.name = "Keep the name under 80 characters."

  const sets = Number(draft.sets)
  if (!Number.isInteger(sets) || sets < 1 || sets > 10) {
    errors.sets = "Use a whole number from 1 to 10."
  }

  const reps = draft.reps.trim()
  if (!reps) errors.reps = "Add reps, like 10 or 30 sec."
  else if (reps.length > 30) errors.reps = "Keep reps under 30 characters."

  return errors
}

function messageOf(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "Something went wrong. Please try again."
}

interface ExerciseLibraryModalProps {
  open: boolean
  onClose: () => void
  menu: Exercise[]
  onAddStarter: () => Promise<void> | void
  onAdd: (input: ExerciseInput) => Promise<void> | void
  onUpdate: (id: string, input: ExerciseInput) => Promise<void> | void
  onDelete: (id: string) => Promise<void> | void
}

export default function ExerciseLibraryModal({
  open,
  onClose,
  menu,
  onAddStarter,
  onAdd,
  onUpdate,
  onDelete,
}: ExerciseLibraryModalProps) {
  const [view, setView] = useState<"list" | "form">("list")
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [errors, setErrors] = useState<DraftErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [addingStarter, setAddingStarter] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Exercise | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!open) return
    setView("list")
    setDraft(EMPTY_DRAFT)
    setEditingId(null)
    setErrors({})
    setFormError(null)
    setActionError(null)
    setPendingDelete(null)
  }, [open])

  const starterNames = useMemo(
    () => new Set(STARTER_EXERCISES.map((item) => item.name.toLowerCase())),
    [],
  )

  const missingStarterCount = useMemo(() => {
    const have = new Set(menu.map((item) => item.name.trim().toLowerCase()))
    return STARTER_EXERCISES.filter(
      (item) => !have.has(item.name.toLowerCase()),
    ).length
  }, [menu])

  const grouped = useMemo(
    () =>
      EXERCISE_CATEGORIES.map((category) => ({
        category,
        items: menu
          .filter((item) => item.category === category)
          .sort((a, b) => a.name.localeCompare(b.name)),
      })).filter((group) => group.items.length > 0),
    [menu],
  )

  function openAdd() {
    setDraft(EMPTY_DRAFT)
    setEditingId(null)
    setErrors({})
    setFormError(null)
    setActionError(null)
    setView("form")
  }

  function openEdit(exercise: Exercise) {
    setDraft(draftFromExercise(exercise))
    setEditingId(exercise.id)
    setErrors({})
    setFormError(null)
    setActionError(null)
    setView("form")
  }

  function backToList() {
    setView("list")
    setEditingId(null)
    setErrors({})
    setFormError(null)
  }

  async function handleStarter() {
    setActionError(null)
    setAddingStarter(true)
    try {
      await onAddStarter()
    } catch (error) {
      setActionError(messageOf(error))
    } finally {
      setAddingStarter(false)
    }
  }

  async function handleSubmit() {
    const nextErrors = validateDraft(draft)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const input: ExerciseInput = {
      name: draft.name.trim(),
      category: draft.category,
      equipment: draft.equipment,
      default_sets: Number(draft.sets),
      default_reps: draft.reps.trim(),
      notes: draft.notes.trim() || null,
    }

    setSaving(true)
    setFormError(null)
    try {
      if (editingId) await onUpdate(editingId, input)
      else await onAdd(input)
      backToList()
    } catch (error) {
      setFormError(messageOf(error))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return
    const target = pendingDelete
    setDeleting(true)
    setActionError(null)
    try {
      await onDelete(target.id)
    } catch (error) {
      setActionError(messageOf(error))
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  const busy = saving || addingStarter || deleting

  return (
    <>
      <Modal
        open={open && !pendingDelete}
        onClose={() => {
          if (busy) return
          if (view === "form") backToList()
          else onClose()
        }}
        title={
          view === "list" ? "My menu" : editingId ? "Edit move" : "Add a move"
        }
        description={
          view === "list"
            ? "The moves you can do. Auto-pick and swaps pull from here."
            : "Sets and reps are the starting point when this move is added to a day."
        }
        maxWidth="max-w-lg"
      >
        {view === "list" ? (
          <div>
            {actionError && (
              <div className="mb-3">
                <InlineNote tone="warning" icon={<AlertCircle size={15} />}>
                  {actionError}
                </InlineNote>
              </div>
            )}

            {menu.length === 0 ? (
              <EmptyState
                compact
                icon={<Dumbbell size={20} />}
                title="Your menu is empty"
                description="Add the moves you know how to do. Starter moves are a balanced set for home workouts — you can edit or remove any of them."
                action={
                  <Button
                    onClick={() => void handleStarter()}
                    loading={addingStarter}
                  >
                    <Sparkles size={14} />
                    Add starter moves
                  </Button>
                }
                secondaryAction={
                  <Button
                    variant="outline"
                    onClick={openAdd}
                    disabled={addingStarter}
                  >
                    <Plus size={14} />
                    Add a move
                  </Button>
                }
              />
            ) : (
              <>
                <div className="max-h-[46vh] space-y-4 overflow-y-auto pr-0.5">
                  {grouped.map((group) => (
                    <section key={group.category}>
                      <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {EXERCISE_CATEGORY_LABELS[group.category]}
                      </h4>
                      <ul className="space-y-1.5">
                        {group.items.map((exercise) => (
                          <li
                            key={exercise.id}
                            className="flex items-start gap-2 rounded-xl border border-border bg-background px-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                                <span className="break-words">
                                  {exercise.name}
                                </span>
                                {starterNames.has(
                                  exercise.name.trim().toLowerCase(),
                                ) && (
                                  <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                    Starter
                                  </span>
                                )}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {exercise.default_sets} ×{" "}
                                {exercise.default_reps} ·{" "}
                                {EXERCISE_EQUIPMENT_LABELS[exercise.equipment]}
                              </p>
                              {exercise.notes && (
                                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                  {exercise.notes}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => openEdit(exercise)}
                                aria-label={`Edit ${exercise.name}`}
                                title="Edit move"
                                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDelete(exercise)}
                                aria-label={`Remove ${exercise.name} from menu`}
                                title="Remove move"
                                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-[#faf0ee] hover:text-error"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                  {missingStarterCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => void handleStarter()}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                    >
                      <Sparkles size={13} />
                      {addingStarter
                        ? "Adding starter moves…"
                        : "Add starter moves"}
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {menu.length} move{menu.length === 1 ? "" : "s"} in your
                      menu
                    </span>
                  )}
                  <Button size="sm" onClick={openAdd} disabled={busy}>
                    <Plus size={14} />
                    Add a move
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {formError && (
              <InlineNote tone="warning" icon={<AlertCircle size={15} />}>
                {formError}
              </InlineNote>
            )}

            <div>
              <label htmlFor="exercise-name" className={labelCls}>
                Move name
              </label>
              <input
                id="exercise-name"
                autoComplete="off"
                maxLength={80}
                value={draft.name}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Glute bridges"
                aria-invalid={Boolean(errors.name)}
                className={fieldCls}
              />
              {errors.name && (
                <p role="alert" className="mt-1.5 text-xs text-error">
                  {errors.name}
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="exercise-category" className={labelCls}>
                  Focus area
                </label>
                <select
                  id="exercise-category"
                  value={draft.category}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      category: e.target.value as ExerciseCategory,
                    }))
                  }
                  className={fieldCls}
                >
                  {EXERCISE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {EXERCISE_CATEGORY_LABELS[category]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="exercise-equipment" className={labelCls}>
                  Equipment
                </label>
                <select
                  id="exercise-equipment"
                  value={draft.equipment}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      equipment: e.target.value as ExerciseEquipment,
                    }))
                  }
                  className={fieldCls}
                >
                  {EXERCISE_EQUIPMENTS.map((equipment) => (
                    <option key={equipment} value={equipment}>
                      {EXERCISE_EQUIPMENT_LABELS[equipment]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="exercise-sets" className={labelCls}>
                  Default sets
                </label>
                <input
                  id="exercise-sets"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10}
                  step={1}
                  value={draft.sets}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, sets: e.target.value }))
                  }
                  aria-invalid={Boolean(errors.sets)}
                  className={`${fieldCls} tabular`}
                />
                {errors.sets && (
                  <p role="alert" className="mt-1.5 text-xs text-error">
                    {errors.sets}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="exercise-reps" className={labelCls}>
                  Default reps
                </label>
                <RepsStepper
                  id="exercise-reps"
                  value={draft.reps}
                  onChange={(next) =>
                    setDraft((prev) => ({ ...prev, reps: next }))
                  }
                  allowCustom
                  ariaLabel="Default reps"
                />
                {errors.reps ? (
                  <p role="alert" className="mt-1.5 text-xs text-error">
                    {errors.reps}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Step reps, holds or time. Use text for formats like 12
                    each side or class.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="exercise-notes" className={labelCls}>
                Form note{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </label>
              <textarea
                id="exercise-notes"
                rows={2}
                maxLength={200}
                value={draft.notes}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="A small cue to remember, like knees tracking over toes"
                className={`${fieldCls} resize-none`}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <Button variant="ghost" onClick={backToList} disabled={saving}>
                <ChevronLeft size={15} />
                Back to menu
              </Button>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={backToList}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button onClick={() => void handleSubmit()} loading={saving}>
                  {editingId ? "Save changes" : "Add to menu"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={open && Boolean(pendingDelete)}
        onClose={() => {
          if (!deleting) setPendingDelete(null)
        }}
        onConfirm={() => void handleDelete()}
        title="Remove this move?"
        message={
          pendingDelete
            ? `“${pendingDelete.name}” will be removed from your menu and from this week's planned sessions. Logged workouts stay in your journal.`
            : ""
        }
        confirmLabel="Remove move"
        busy={deleting}
      />
    </>
  )
}
