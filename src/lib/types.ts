export type MealType = "Breakfast" | "Lunch" | "Dinner" | "Snack"

export type DayOfWeek = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun"

export type ISODate = string

export type StockStatus = "in_stock" | "low" | "out"

export type Sex = "male" | "female"

export type Goal = "lose" | "maintain" | "build"

export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active"

export type ActivityType = "cardio" | "strength" | "mobility" | "other"

export type ActivityStatus = "planned" | "completed"

/** Self-reported effort. "unknown" = not stated; never inferred silently. */

export type Intensity = "easy" | "moderate" | "vigorous" | "unknown"

/** How the workout felt afterwards. */

export type Feel = "great" | "good" | "okay" | "tired" | "sore"

export interface MealIngredient {
  id: string

  meal_id: string

  item_name: string

  quantity: number

  unit: string
}

export interface Meal {
  id: string

  user_id: string

  name: string

  calories: number

  protein_g: number

  carbs_g: number

  fat_g: number

  description?: string | null

  prep_time_min?: number | null

  instructions?: string | null

  ingredients: MealIngredient[]
}

export interface InventoryItem {
  id: string

  user_id: string

  item_name: string

  quantity?: number | null

  unit?: string | null

  stock_status: StockStatus

  household_id?: string | null
}

export interface MealPlanSlot {
  id: string

  user_id: string

  date: ISODate

  meal_type: MealType

  meal_id: string | null

  servings: number
}

export interface GroceryItem {
  id: string

  user_id: string

  week_start: ISODate

  item_name: string

  quantity: number

  unit: string

  is_bought: boolean

  /** "plan" rows are derived from the meal plan; "manual" rows are user-added. */

  source: "plan" | "manual"
}

export interface Activity {
  id: string

  user_id: string

  date: ISODate

  /** Coarse category used for icons and breakdowns (migration 002 check). */

  activity_type: ActivityType

  duration_min: number

  status: ActivityStatus

  scheduled_time?: string | null

  notes?: string | null

  /** Specific activity as typed (e.g. "Badminton"). Null on legacy rows. */

  name?: string | null

  distance_km?: number | null

  intensity?: Intensity | null

  /** Laps, elevation, exercises/sets/reps — context-specific specifics. */

  details?: string | null

  /** How the workout felt afterwards (great/good/okay/tired/sore). */

  feel?: Feel | null

  /** Set only when the user explicitly shared it. Null/undefined = private. */

  shared_at?: string | null
}

/** One food inside a logged meal slot (e.g. "Roti canai" in Breakfast). */

export interface LoggedFoodItem {
  id: string

  food: string

  calories: number

  protein_g: number

  carbs_g: number

  fat_g: number

  /** Optional until the food source provides sugar data. */

  sugar_g?: number | null

  /** What the AI identified the food as. Null when the user named it. */

  ai_dish?: string | null

  /** The portion the AI assumed, e.g. "1 packet (~250 g)". */

  ai_portion?: string | null

  /** The AI's reasoning for the estimate. */

  ai_justification?: string | null

  /** How sure the AI was about the identification. */

  ai_confidence?: "low" | "medium" | "high" | null

  /** The user's correction, e.g. "no this is nasi ayam". */

  user_correction?: string | null

  /** Where the numbers came from. */

  source?: "ai" | "corrected" | "manual" | null

  /** Set when the food clashes with the user's saved avoid list. */

  flag_level?: "warning" | "danger" | null

  /** Why it was flagged, e.g. "high sugar — visceral fat". */

  flag_reason?: string | null
}

export interface LoggedMeal {
  /** Foods logged in this slot. A slot exists only when it holds at least one. */

  foods: LoggedFoodItem[]

  /** Sum of `foods`. Derived by `buildLoggedMeal` so it can never drift. */

  calories: number

  protein_g: number

  carbs_g: number

  fat_g: number

  sugar_g: number
}

export interface UserProfile {
  user_id: string

  age: number

  sex: Sex

  height_cm: number

  weight_kg: number

  goal: Goal

  activity_level: ActivityLevel

  bmr_kcal: number

  tdee_kcal: number

  daily_calorie_target: number

  protein_g_target: number

  carbs_g_target: number

  fat_g_target: number

  daily_activity_min: number

  ai_notes: string | null

  updated_at?: string
}

export interface DayCalories {
  day: DayOfWeek

  plannedKcal: number

  slots: number
}

export interface MacroTotals {
  protein_g: number

  carbs_g: number

  fat_g: number
}

/** One weigh-in — the user's recorded weight on a date. */

export interface WeightLogEntry {
  id: string

  user_id: string

  date: ISODate

  weight_kg: number
}

/** AI-written weekly progress report, non-jargony and health-first. */

export interface WeeklyProgressReport {
  /** Overall progress score the AI assigns from the week's summary (1–5). */

  rating: number

  /** Short reason behind the score, e.g. "Strong week — consistent deficit". */

  rating_label: string

  headline: string

  weight_note: string

  highlights: string[]

  next_steps: string[]
}

/** A saved weekly check-in: the metric snapshot plus the AI score + report. */

export interface WeeklyCheckin {
  id: string

  user_id: string

  week_start: ISODate

  weight_delta_kg: number | null

  avg_calories: number | null

  avg_protein_g: number | null

  activity_min: number | null

  rating: number

  rating_label: string

  note: string | null

  report: WeeklyProgressReport

  created_at?: string

  updated_at?: string
}

export interface DashboardSummary {
  meals: number

  uniqueIngredients: number

  inStock: number

  lowStock: number

  outOfStock: number

  plannedSlots: number

  groceryTotal: number

  groceryBought: number

  groceryLeft: number

  week: DayCalories[]

  weekAvgKcal: number

  targetKcal: number | null

  weekMacros: MacroTotals | null

  dailyMacroTarget: MacroTotals | null

  profile: UserProfile | null
}

/* ── Community ────────────────────────────────────────────────────── */

export type PostKind = "meal" | "recipe" | "activity" | "update"

export type FriendshipStatus = "pending" | "accepted"

export interface AppProfile {
  id: string

  display_name: string

  handle: string

  bio: string
}

export interface Friendship {
  id: string

  requester_id: string

  addressee_id: string

  status: FriendshipStatus

  created_at: string

  accepted_at?: string | null
}

/** A friendship row plus the other side's profile, flattened for UI use. */

export interface FriendRow {
  id: string

  status: FriendshipStatus

  created_at: string

  requester_is_me: boolean

  peer: AppProfile
}

/** Optional fields attached to a post depending on its kind. */

export interface PostSnapshot {
  name?: string

  calories?: number

  protein_g?: number

  carbs_g?: number

  fat_g?: number

  prep_time_min?: number | null

  ingredients?: string[]

  ingredient_count?: number

  activity_type?: ActivityType

  duration_min?: number

  status?: ActivityStatus

  distance_km?: number

  intensity?: Intensity

  feel?: Feel
}

export interface FeedPost {
  id: string

  author_id: string

  kind: PostKind

  /** Optional headline / description shown above the body text. */

  description: string

  content: string

  snapshot: PostSnapshot

  created_at: string

  author: AppProfile

  likes: number

  likedByMe: boolean

  comments: number
}

/* ── Group activity plans ─────────────────────────────────────────────── */

export type RsvpStatus = "invited" | "going" | "maybe" | "declined"

export interface PlanParticipant {
  id: string

  plan_id: string

  user_id: string

  rsvp: RsvpStatus

  /** Synced Activity row created when the user RSVPs "going". */

  activity_id?: string | null

  profile: AppProfile
}

export interface ActivityPlan {
  id: string

  creator_id: string

  title: string

  activity_type: ActivityType

  plan_date: ISODate

  plan_time?: string | null

  location?: string | null

  details?: string | null

  duration_min: number

  created_at: string

  creator: AppProfile

  participants: PlanParticipant[]

  myRsvp: RsvpStatus
}

export interface PlanComment {
  id: string

  plan_id: string

  author_id: string

  content: string

  created_at: string

  author: AppProfile
}

export interface FeedComment {
  id: string

  post_id: string

  author_id: string

  content: string

  created_at: string

  author: AppProfile
}

/* ── Households ─────────────────────────────────────────────────────────── */

export interface HouseholdMember {
  /** The member's user id. */

  id: string

  role: "owner" | "member"

  profile: AppProfile
}

export interface Household {
  id: string

  name: string

  created_by: string

  my_role: "owner" | "member"

  members: HouseholdMember[]
}

/** One item the AI detected in a pantry photo, before it is merged. */

export interface ScannedInventoryItem {
  name: string

  quantity: number | null

  unit: string | null
}

/* ── Workout planner ───────────────────────────────────────────────────── */

export type ExerciseCategory =
  | "lower_body"

  | "upper_body"

  | "core"

  | "cardio"

  | "pilates"

  | "full_body"

export type ExerciseEquipment =
  | "bodyweight"

  | "dumbbell"

  | "fabric_band"

  | "long_pilates_band"

  | "studio"

/** A day's focus: one exercise category, a combo, or a rest day. */

export type WorkoutFocusKey =
  | ExerciseCategory

  | "cardio_core"

  | "rest"

export type WorkoutSessionStatus = "planned" | "completed" | "skipped"

/** A reusable move in the user's own exercise menu ("whiteboard"). */

export interface Exercise {
  id: string

  user_id: string

  name: string

  category: ExerciseCategory

  equipment: ExerciseEquipment

  default_sets: number

  /** Free text so "12/side", "30 sec" or "15 min" all fit. */

  default_reps: string

  notes: string | null

  created_at?: string
}

/** A recurring weekday focus (0 = Monday … 6 = Sunday). */

export interface WorkoutSplitDay {
  user_id: string

  day_of_week: number

  focus_key: WorkoutFocusKey

  updated_at?: string
}

/** A concretely dated session — planned picks, then completed. */

export interface WorkoutSession {
  id: string

  user_id: string

  date: ISODate

  /** Snapshot of the focus the session was done with (completed rows). */

  focus_key: WorkoutFocusKey

  duration_min: number

  status: WorkoutSessionStatus

  feel: Feel | null

  notes: string | null

  /** The linked `activities` row created when the session was completed. */

  activity_id: string | null
}

export interface WorkoutSessionItem {
  id: string

  session_id: string

  exercise_id: string

  sets: number

  reps: string

  weight_kg: number | null

  is_completed: boolean

  position: number
}

/** A session item joined with its menu entry. */

export interface WorkoutItemView extends WorkoutSessionItem {
  exercise: Exercise | null
}

/** One effective day in the planner: template focus + any saved session. */

export interface WorkoutDayView {
  date: ISODate

  focus_key: WorkoutFocusKey

  is_rest_day: boolean

  /** Persisted row, or null when the day is still following the template. */

  session: WorkoutSession | null

  items: WorkoutItemView[]
}

export interface WorkoutWeek {
  weekStart: ISODate

  days: WorkoutDayView[]

  /** exerciseId → most recent completed date (drives rotation freshness). */

  usage: Record<string, ISODate>
}
