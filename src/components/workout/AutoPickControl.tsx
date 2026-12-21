import { ChevronDown, Sparkles } from "lucide-react"
import {
  AUTO_PICK_COUNTS,
  type AutoPickCount,
} from "../../lib/workoutPlan"
import { Button } from "../ui"

interface AutoPickControlProps {
  count: AutoPickCount
  onCountChange: (count: AutoPickCount) => void
  onAutoPick: () => void
  loading?: boolean
  disabled?: boolean
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger"
}

export default function AutoPickControl({
  count,
  onCountChange,
  onAutoPick,
  loading = false,
  disabled = false,
  variant = "primary",
}: AutoPickControlProps) {
  return (
    <div className="inline-flex items-center gap-1.5">
      <Button
        variant={variant}
        size="sm"
        onClick={onAutoPick}
        loading={loading}
        disabled={disabled}
      >
        <Sparkles size={14} />
        Auto-pick
      </Button>
      <label className="relative inline-flex items-center">
        <span className="sr-only">Moves to auto-pick</span>
        <select
          value={count}
          onChange={(event) =>
            onCountChange(Number(event.target.value) as AutoPickCount)
          }
          disabled={disabled || loading}
          className="h-9 appearance-none rounded-lg border border-border bg-background pl-2.5 pr-7 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
        >
          {AUTO_PICK_COUNTS.map((value) => (
            <option key={value} value={value}>
              {value} moves
            </option>
          ))}
        </select>
        <ChevronDown
          size={12}
          className="pointer-events-none absolute right-2 text-muted-foreground"
        />
      </label>
    </div>
  )
}
