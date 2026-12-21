import { useEffect, useState } from "react"
import { Check, Minus, Plus } from "lucide-react"
import {
  formatWorkoutRepsValue,
  parseWorkoutReps,
  stepWorkoutReps,
} from "../../lib/workoutPlan"

interface RepsStepperProps {
  value: string
  onChange: (next: string) => void
  onBlur?: () => void
  id?: string
  disabled?: boolean
  allowCustom?: boolean
  compact?: boolean
  ariaLabel?: string
  className?: string
}

const ICON_BUTTON =
  "inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:pointer-events-none disabled:opacity-40"

const TOGGLE_BUTTON =
  "shrink-0 rounded-md px-1.5 py-1 text-[11px] font-medium text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground disabled:opacity-40"

const COMPACT_ICON_BUTTON =
  "inline-flex h-7 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:pointer-events-none disabled:opacity-40"

const COMPACT_INPUT =
  "h-7 w-8 shrink-0 appearance-none rounded-md border border-border bg-background px-0 text-center text-xs font-semibold tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"

export default function RepsStepper({
  value,
  onChange,
  onBlur,
  id,
  disabled = false,
  allowCustom = false,
  compact = false,
  ariaLabel = "Reps",
  className = "",
}: RepsStepperProps) {
  const parsed = parseWorkoutReps(value)
  const [forceText, setForceText] = useState(false)
  const [numberText, setNumberText] = useState(
    parsed.value != null ? String(parsed.value) : "",
  )
  const [textValue, setTextValue] = useState(value)
  const textMode = forceText || parsed.kind === "custom"
  const canStep =
    parsed.value != null &&
    parsed.kind !== "custom" &&
    parsed.kind !== "class"

  useEffect(() => {
    if (parsed.value != null) setNumberText(String(parsed.value))
  }, [parsed.value])

  useEffect(() => {
    if (textMode) setTextValue(value)
  }, [textMode, value])

  function handleNumberText(raw: string) {
    setNumberText(raw)
    if (!canStep || parsed.value == null) return
    const text = raw.trim()
    if (!/^\d+$/.test(text)) return
    const next = Number(text)
    if (next < parsed.min || next > parsed.max) return
    const kind = parsed.kind
    if (kind === "custom" || kind === "class") return
    const formatted = formatWorkoutRepsValue(kind, next)
    if (formatted !== value) onChange(formatted)
  }

  function handleNumberBlur() {
    if (canStep && parsed.value != null) {
      const kind = parsed.kind
      if (kind !== "custom" && kind !== "class") {
        const text = numberText.trim()
        if (/^\d+$/.test(text)) {
          const next = Number(text)
          if (next >= parsed.min && next <= parsed.max) {
            const formatted = formatWorkoutRepsValue(kind, next)
            if (formatted !== value) onChange(formatted)
            setNumberText(String(next))
            onBlur?.()
            return
          }
        }
      }
      setNumberText(String(parsed.value))
    } else {
      setNumberText("")
    }
    onBlur?.()
  }

  function handleStep(direction: -1 | 1) {
    const next = stepWorkoutReps(value, direction)
    if (next != null) onChange(next)
  }

  function handleUseStepper() {
    setForceText(false)
    if (parsed.kind === "custom" || parsed.kind === "class") {
      onChange("10")
    }
  }

  function handleTextChange(raw: string) {
    setTextValue(raw)
    onChange(raw)
  }

  function handleTextBlur() {
    const trimmed = textValue.trim()
    if (!trimmed) {
      setTextValue(value)
    } else if (trimmed !== value) {
      setTextValue(trimmed)
      onChange(trimmed)
    } else if (trimmed !== textValue) {
      setTextValue(trimmed)
    }
    onBlur?.()
  }

  if (allowCustom && textMode) {
    if (compact) {
      return (
        <div className={`flex min-w-0 shrink-0 items-center gap-1 ${className}`}>
          <input
            id={id}
            type="text"
            autoComplete="off"
            maxLength={30}
            value={textValue}
            onChange={(event) => handleTextChange(event.target.value)}
            onBlur={handleTextBlur}
            disabled={disabled}
            placeholder="10, 12/side, 30 sec"
            aria-label={`${ariaLabel} as text`}
            className="h-7 w-24 rounded-md border border-border bg-background px-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
          />
          {!disabled && (
            <button
              type="button"
              onClick={handleUseStepper}
              title="Use stepper"
              aria-label="Use stepper"
              className={COMPACT_ICON_BUTTON}
            >
              <Check size={13} />
            </button>
          )}
        </div>
      )
    }
    return (
      <div className={`flex min-w-0 flex-wrap items-center gap-1.5 ${className}`}>
        <input
          id={id}
          type="text"
          autoComplete="off"
          maxLength={30}
          value={textValue}
          onChange={(event) => handleTextChange(event.target.value)}
          onBlur={handleTextBlur}
          disabled={disabled}
          placeholder="e.g. 10, 12/side, 30 sec"
          aria-label={`${ariaLabel} as text`}
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
        />
        {!disabled && (
          <button
            type="button"
            onClick={handleUseStepper}
            className={TOGGLE_BUTTON}
          >
            Use stepper
          </button>
        )}
      </div>
    )
  }

  if (!canStep || parsed.value == null) {
    const staticLabel = parsed.kind === "class" ? "Per class" : value || "—"
    if (compact) {
      if (allowCustom && !disabled) {
        return (
          <button
            id={id}
            type="button"
            onClick={() => setForceText(true)}
            title="Edit reps as text"
            aria-label={`${ariaLabel}: edit as text`}
            className={`inline-flex h-7 max-w-[8.5rem] min-w-0 shrink-0 items-center truncate rounded-md border border-dashed border-border bg-muted/50 px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring ${className}`}
          >
            {staticLabel}
          </button>
        )
      }
      return (
        <span
          id={id}
          className={`inline-flex h-7 max-w-[8.5rem] min-w-0 shrink-0 items-center truncate rounded-md border border-border bg-muted/50 px-2 text-xs font-medium text-muted-foreground ${className}`}
        >
          {staticLabel}
        </span>
      )
    }
    return (
      <div className={`flex min-w-0 flex-wrap items-center gap-1.5 ${className}`}>
        <span
          id={id}
          className="inline-flex h-9 items-center rounded-lg border border-border bg-muted/50 px-2.5 text-xs font-medium text-muted-foreground"
        >
          {staticLabel}
        </span>
        {allowCustom && !disabled && (
          <button
            type="button"
            onClick={() => setForceText(true)}
            className={TOGGLE_BUTTON}
          >
            Edit as text
          </button>
        )}
      </div>
    )
  }

  if (compact) {
    return (
      <div className={`flex min-w-0 shrink-0 items-center gap-1 ${className}`}>
        <button
          type="button"
          onClick={() => handleStep(-1)}
          onMouseDown={(event) => event.preventDefault()}
          disabled={disabled || parsed.value <= parsed.min}
          aria-label={`Decrease ${ariaLabel.toLowerCase()}`}
          className={COMPACT_ICON_BUTTON}
        >
          <Minus size={13} />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={parsed.min}
          max={parsed.max}
          step={parsed.step}
          value={numberText}
          onChange={(event) => handleNumberText(event.target.value)}
          onBlur={handleNumberBlur}
          disabled={disabled}
          aria-label={`${ariaLabel} value`}
          className={COMPACT_INPUT}
        />
        <button
          type="button"
          onClick={() => handleStep(1)}
          onMouseDown={(event) => event.preventDefault()}
          disabled={disabled || parsed.value >= parsed.max}
          aria-label={`Increase ${ariaLabel.toLowerCase()}`}
          className={COMPACT_ICON_BUTTON}
        >
          <Plus size={13} />
        </button>
      </div>
    )
  }

  return (
    <div className={`flex min-w-0 flex-wrap items-center gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => handleStep(-1)}
        onMouseDown={(event) => event.preventDefault()}
        disabled={disabled || parsed.value <= parsed.min}
        aria-label={`Decrease ${ariaLabel.toLowerCase()}`}
        className={ICON_BUTTON}
      >
        <Minus size={14} />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={parsed.min}
        max={parsed.max}
        step={parsed.step}
        value={numberText}
        onChange={(event) => handleNumberText(event.target.value)}
        onBlur={handleNumberBlur}
        disabled={disabled}
        aria-label={`${ariaLabel} value`}
        className="h-9 w-12 shrink-0 rounded-lg border border-border bg-background text-center text-sm font-semibold tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
      />
      <button
        type="button"
        onClick={() => handleStep(1)}
        onMouseDown={(event) => event.preventDefault()}
        disabled={disabled || parsed.value >= parsed.max}
        aria-label={`Increase ${ariaLabel.toLowerCase()}`}
        className={ICON_BUTTON}
      >
        <Plus size={14} />
      </button>
      <span className="ml-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
        {parsed.unitLabel}
      </span>
      {allowCustom && !disabled && (
        <button
          type="button"
          onClick={() => setForceText(true)}
          className={TOGGLE_BUTTON}
        >
          Edit as text
        </button>
      )}
    </div>
  )
}
