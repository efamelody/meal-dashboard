import { useCallback } from "react"
import { useSearchParams } from "react-router-dom"
import { Dumbbell, UtensilsCrossed } from "lucide-react"
import { isISODate, startOfWeek, toISODate } from "../lib/dates"
import type { ISODate } from "../lib/types"
import { SegmentedControl } from "../components/ui"
import MealPlanner from "./planner/MealPlanner"
import WorkoutPlanner from "./planner/WorkoutPlanner"

type PlannerTab = "meals" | "workouts"

export default function PlannerPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const weekParam = searchParams.get("week")
  const weekStart: ISODate = isISODate(weekParam) ? weekParam : startOfWeek()
  const today = toISODate(new Date())
  const tab: PlannerTab =
    searchParams.get("tab") === "workouts" ? "workouts" : "meals"
  const autoOpenAi = tab === "workouts" && searchParams.get("ai") === "1"

  const handleAiAutoOpened = useCallback(() => {
    setSearchParams(
      (prev) => {
        const sp = new URLSearchParams(prev)
        sp.delete("ai")
        return sp
      },
      { replace: true },
    )
  }, [setSearchParams])

  function changeWeek(next: ISODate) {
    const sp = new URLSearchParams(searchParams)
    sp.set("week", next)
    setSearchParams(sp)
  }

  function changeTab(next: PlannerTab) {
    const sp = new URLSearchParams(searchParams)
    if (next === "meals") sp.delete("tab")
    else sp.set("tab", next)
    setSearchParams(sp)
  }

  const tabs = (
    <SegmentedControl<PlannerTab>
      items={[
        {
          id: "meals",
          label: "Meals",
          icon: <UtensilsCrossed size={14} />,
        },
        {
          id: "workouts",
          label: "Workouts",
          icon: <Dumbbell size={14} />,
        },
      ]}
      value={tab}
      onChange={changeTab}
    />
  )

  const shared = {
    weekStart,
    today,
    onWeekChange: changeWeek,
    onToday: () => changeWeek(startOfWeek()),
    tabs,
  }

  return tab === "workouts" ? (
    <WorkoutPlanner
      {...shared}
      autoOpenAi={autoOpenAi}
      onAiAutoOpened={handleAiAutoOpened}
    />
  ) : (
    <MealPlanner {...shared} />
  )
}
