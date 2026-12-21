// Data layer — Supabase-backed, structure matches src/lib/types.ts.

// The app authenticates with the service-role key for now (single-user dev),

// which bypasses RLS. Function signatures are unchanged so pages don't care.

import { supabase, getUserId } from "./supabase"

import { addDays, parseISODate, startOfWeek, toISODate } from "./dates"

import { isKnownActivityName, normalizeActivityName } from "./activityMeta"

import { DEFAULT_WORKOUT_SPLIT, STARTER_EXERCISES } from "./workoutMeta"

import { buildWorkoutActivityDraft } from "./workoutPlan"

import type { AdjustmentResult } from "./workoutPlan"
import type { GeneratedWorkoutPlan } from "./workoutAi"

import type {
  Meal,
  MealIngredient,
  InventoryItem,
  MealPlanSlot,
  GroceryItem,
  Activity,
  UserProfile,
  DayOfWeek,
  MealType,
  StockStatus,
  DashboardSummary,
  DayCalories,
  MacroTotals,
  ISODate,
  Intensity,
  AppProfile,
  FriendRow,
  Friendship,
  FeedComment,
  FeedPost,
  PostKind,
  PostSnapshot,
  ActivityPlan,
  PlanParticipant,
  PlanComment,
  RsvpStatus,
  Household,
  HouseholdMember,
  ScannedInventoryItem,
  WeightLogEntry,

  WeeklyCheckin,

  Exercise,

  Feel,

  WorkoutDayView,

  WorkoutFocusKey,

  WorkoutItemView,

  WorkoutSession,

  WorkoutSessionStatus,

  WorkoutSplitDay,

  WorkoutWeek,
} from "./types"
import { STAPLE_ITEMS } from "./staples"

import type { HealthProfile } from "./healthProfile"

const DAYS: DayOfWeek[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

const MEAL_TYPES: MealType[] = ["Breakfast", "Lunch", "Dinner", "Snack"]

interface IngredientTotal {
  quantity: number

  unit: string
}

function mapIngredient(row: any): MealIngredient {
  return {
    id: row.id,

    meal_id: row.meal_id,

    item_name: row.item_name,

    quantity: Number(row.quantity),

    unit: row.unit,
  }
}

function mapMeal(row: any): Meal {
  return {
    id: row.id,

    user_id: row.user_id,

    name: row.name,

    calories: Number(row.calories),

    protein_g: Number(row.protein_g),

    carbs_g: Number(row.carbs_g),

    fat_g: Number(row.fat_g),

    description: row.description ?? null,

    prep_time_min: row.prep_time_min ?? null,

    instructions: row.instructions ?? null,

    ingredients: (row.meal_ingredients ?? []).map(mapIngredient),
  }
}

function mapInventory(row: any): InventoryItem {
  return {
    id: row.id,

    user_id: row.user_id,

    item_name: row.item_name,

    quantity: row.quantity != null ? Number(row.quantity) : undefined,

    unit: row.unit ?? undefined,

    stock_status: row.stock_status as StockStatus,

    household_id: row.household_id ?? null,
  }
}

function mapGrocery(row: any): GroceryItem {
  return {
    id: row.id,

    user_id: row.user_id,

    week_start: row.week_start,

    item_name: row.item_name,

    quantity: Number(row.quantity),

    unit: row.unit,

    is_bought: row.is_bought,

    source: row.source === "manual" ? "manual" : "plan",
  }
}

// ── Meals ──────────────────────────────────────────────────────────────────

export async function getMeals(): Promise<Meal[]> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("meals")

    .select("*, meal_ingredients(*)")

    .eq("user_id", userId)

    .order("created_at", { ascending: true })

  if (error) {
    console.error("getMeals:", error.message)

    return []
  }

  return (data ?? []).map(mapMeal)
}

/** Ingredient as entered in the meal editor — no db ids yet. */

export interface MealIngredientDraft {
  item_name: string

  quantity: number

  unit: string
}

export interface MealInput {
  name: string

  calories: number

  protein_g: number

  carbs_g: number

  fat_g: number

  description?: string | null

  prep_time_min?: number | null

  instructions?: string | null

  ingredients: MealIngredientDraft[]
}

export async function addMeal(meal: MealInput): Promise<Meal> {
  const userId = await getUserId()

  const { data: mealRow, error: mealError } = await supabase

    .from("meals")

    .insert({
      user_id: userId,

      name: meal.name,

      calories: meal.calories,

      protein_g: meal.protein_g,

      carbs_g: meal.carbs_g,

      fat_g: meal.fat_g,

      description: meal.description ?? null,

      prep_time_min: meal.prep_time_min ?? null,

      instructions: meal.instructions ?? null,
    })

    .select()

    .single()

  if (mealError) throw mealError

  let ingredients: MealIngredient[] = []

  const ings = meal.ingredients.map((i) => ({
    meal_id: mealRow.id,

    item_name: i.item_name,

    quantity: i.quantity,

    unit: i.unit,
  }))

  if (ings.length) {
    const { data: ingRows, error: ingError } = await supabase

      .from("meal_ingredients")

      .insert(ings)

      .select()

    if (ingError) throw ingError

    ingredients = (ingRows ?? []).map(mapIngredient)
  }

  return { ...mapMeal(mealRow), ingredients }
}

export interface MealChanges {
  name?: string

  calories?: number

  protein_g?: number

  carbs_g?: number

  fat_g?: number

  description?: string | null

  prep_time_min?: number | null

  instructions?: string | null

  /** When provided, replaces the full ingredient list. */

  ingredients?: MealIngredientDraft[]
}

/**
 * Update an existing meal. Ingredient replacement is a deliberate
 * delete + insert inside the user's own meal (RLS-scoped), which matches
 * how addMeal builds the list.
 */

export async function updateMeal(
  id: string,

  changes: MealChanges,
): Promise<Meal> {
  const patch: Record<string, unknown> = {}

  const scalar: Array<keyof MealChanges> = [
    "name",

    "calories",

    "protein_g",

    "carbs_g",

    "fat_g",

    "description",

    "prep_time_min",

    "instructions",
  ]

  for (const key of scalar) {
    if (changes[key] !== undefined) patch[key] = changes[key]
  }

  if (Object.keys(patch).length) {
    const { error } = await supabase.from("meals").update(patch).eq("id", id)

    if (error) throw error
  }

  if (changes.ingredients) {
    const { error: delError } = await supabase

      .from("meal_ingredients")

      .delete()

      .eq("meal_id", id)

    if (delError) throw delError

    if (changes.ingredients.length) {
      const { error: insError } = await supabase

        .from("meal_ingredients")

        .insert(changes.ingredients.map((i) => ({ meal_id: id, ...i })))

      if (insError) throw insError
    }
  }

  const { data, error } = await supabase

    .from("meals")

    .select("*, meal_ingredients(*)")

    .eq("id", id)

    .single()

  if (error) throw error

  return mapMeal(data)
}

export async function deleteMeal(id: string): Promise<void> {
  const { error } = await supabase.from("meals").delete().eq("id", id)

  if (error) throw error
}

export async function getIngredientSuggestions(): Promise<string[]> {
  const [meals, inventory] = await Promise.all([getMeals(), getInventory()])

  const names = new Set<string>()

  for (const staple of STAPLE_ITEMS) names.add(staple)

  for (const meal of meals) {
    for (const ing of meal.ingredients) names.add(ing.item_name.trim())
  }

  for (const item of inventory) names.add(item.item_name.trim())

  const ordered: string[] = []

  for (const staple of STAPLE_ITEMS) {
    if (names.has(staple)) ordered.push(staple)
  }

  const rest = [...names]

    .filter((n) => !ordered.includes(n))

    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))

  return [...ordered, ...rest].filter(Boolean)
}

// ── Inventory ─────────────────────────────────────────────────────────────

/**
 * The household the signed-in user belongs to, or null. Falls back to null
 * (gracefully) if the households migration hasn't been run yet, in which case
 * inventory stays scoped to the user.
 */

async function getMyHouseholdId(): Promise<string | null> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("household_members")

    .select("household_id")

    .eq("user_id", userId)

    .maybeSingle()

  if (error) {
    console.error("getMyHouseholdId:", error.message)

    return null
  }

  return data?.household_id ?? null
}

export async function getInventory(): Promise<InventoryItem[]> {
  const householdId = await getMyHouseholdId()

  let query = supabase.from("inventory").select("*")

  if (householdId) {
    query = query.eq("household_id", householdId)
  } else {
    const userId = await getUserId()

    query = query.eq("user_id", userId)
  }

  const { data, error } = await query.order("created_at", { ascending: true })

  if (error) {
    console.error("getInventory:", error.message)

    return []
  }

  return (data ?? []).map(mapInventory)
}

export async function addInventoryItem(
  item: Omit<InventoryItem, "id" | "user_id">,
): Promise<InventoryItem> {
  const userId = await getUserId()

  const householdId = await getMyHouseholdId()

  const { data, error } = await supabase

    .from("inventory")

    .insert({
      user_id: userId,

      household_id: householdId,

      item_name: item.item_name,

      quantity: item.quantity ?? null,

      unit: item.unit ?? null,

      stock_status: item.stock_status,
    })

    .select()

    .single()

  if (error) throw error

  return mapInventory(data)
}

export async function updateInventoryItem(
  id: string,

  changes: Partial<InventoryItem>,
): Promise<void> {
  const patch: Record<string, unknown> = {}

  if (changes.item_name !== undefined) patch.item_name = changes.item_name

  if (changes.quantity !== undefined) patch.quantity = changes.quantity

  if (changes.unit !== undefined) patch.unit = changes.unit

  if (changes.stock_status !== undefined)
    patch.stock_status = changes.stock_status

  const { error } = await supabase.from("inventory").update(patch).eq("id", id)

  if (error) throw error
}

export async function deleteInventoryItem(id: string): Promise<void> {
  const { error } = await supabase.from("inventory").delete().eq("id", id)

  if (error) throw error
}

// ── Households ─────────────────────────────────────────────────────────────

async function fetchHouseholdWithMembers(
  householdId: string,
): Promise<Household> {
  const userId = await getUserId()

  const { data: h, error } = await supabase

    .from("households")

    .select("*")

    .eq("id", householdId)

    .single()

  if (error) throw new Error(`fetchHousehold: ${error.message}`)

  const { data: memberRows, error: memErr } = await supabase

    .from("household_members")

    .select("*")

    .eq("household_id", householdId)

  if (memErr) throw new Error(`fetchHousehold members: ${memErr.message}`)

  const profiles = await attachProfiles(
    (memberRows ?? []).map((m) => m.user_id),
  )

  const me = (memberRows ?? []).find((m) => m.user_id === userId)

  return {
    id: h.id,

    name: h.name,

    created_by: h.created_by,

    my_role: me?.role ?? "member",

    members: (memberRows ?? []).map(
      (m): HouseholdMember => ({
        id: m.user_id,

        role: m.role as HouseholdMember["role"],

        profile: profiles.get(m.user_id) ?? {
          id: m.user_id,

          display_name: "",

          handle: "member",

          bio: "",
        },
      }),
    ),
  }
}

export async function getMyHousehold(): Promise<Household | null> {
  const householdId = await getMyHouseholdId()

  if (!householdId) return null

  try {
    return await fetchHouseholdWithMembers(householdId)
  } catch (err) {
    console.error("getMyHousehold:", err)

    return null
  }
}

/**
 * Create a household for the current user (who becomes the owner) and move any
 * personal inventory rows into it so nothing is lost when the pantry goes
 * shared.
 */

export async function createHousehold(name: string): Promise<Household> {
  const userId = await getUserId()

  const existingId = await getMyHouseholdId()

  if (existingId) return fetchHouseholdWithMembers(existingId)

  const clean = name.trim() || "My household"

  const { data: h, error } = await supabase

    .from("households")

    .insert({ name: clean, created_by: userId })

    .select()

    .single()

  if (error) throw new Error(`createHousehold: ${error.message}`)

  const { error: memErr } = await supabase

    .from("household_members")

    .insert({ household_id: h.id, user_id: userId, role: "owner" })

  if (memErr) throw new Error(`createHousehold membership: ${memErr.message}`)

  await supabase

    .from("inventory")

    .update({ household_id: h.id })

    .eq("user_id", userId)

    .is("household_id", null)

  return fetchHouseholdWithMembers(h.id)
}

/** Add a friend to the caller's household. The friend joins instantly. */

export async function inviteToHousehold(friendUserId: string): Promise<void> {
  const householdId = await getMyHouseholdId()

  if (!householdId) throw new Error("inviteToHousehold: no household")

  const { error } = await supabase.from("household_members").insert({
    household_id: householdId,

    user_id: friendUserId,

    role: "member",
  })

  if (error) throw new Error(`inviteToHousehold: ${error.message}`)
}

/** A friend self-joins via a share link. */

export async function joinHousehold(householdId: string): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase.from("household_members").insert({
    household_id: householdId,

    user_id: userId,

    role: "member",
  })

  if (error) throw new Error(`joinHousehold: ${error.message}`)
}

/**
 * Merge a batch of AI-detected pantry items into the current inventory.
 * Matching names (case-insensitive) increment quantity when the unit matches,
 * otherwise just flip to in-stock; unknown names are inserted as new rows.
 * Returns the refreshed inventory.
 */

export async function applyScannedItems(
  items: ScannedInventoryItem[],
): Promise<InventoryItem[]> {
  const existing = await getInventory()

  const byKey = new Map<string, InventoryItem>()

  for (const item of existing) {
    byKey.set(item.item_name.trim().toLowerCase(), item)
  }

  for (const scanned of items) {
    const name = scanned.name.trim()

    if (!name) continue

    const key = name.toLowerCase()

    const found = byKey.get(key)

    if (!found) {
      const row = await addInventoryItem({
        item_name: name,

        quantity: scanned.quantity ?? null,

        unit: scanned.unit ?? null,

        stock_status: "in_stock",
      })

      byKey.set(key, row)

      continue
    }

    const sameUnit =
      scanned.unit != null &&
      found.unit != null &&
      scanned.unit.trim().toLowerCase() === found.unit.trim().toLowerCase()

    const patch: Partial<InventoryItem> = { stock_status: "in_stock" }

    if (scanned.quantity != null && scanned.quantity > 0) {
      if (sameUnit) {
        patch.quantity = (found.quantity ?? 0) + scanned.quantity
      } else if (found.quantity == null) {
        patch.quantity = scanned.quantity
      }
    }

    await updateInventoryItem(found.id, patch)

    Object.assign(found, patch)
  }

  return getInventory()
}

// ── Meal Plan ─────────────────────────────────────────────────────────────

export async function getMealPlan(weekStart: ISODate): Promise<MealPlanSlot[]> {
  const userId = await getUserId()

  const weekEnd = addDays(weekStart, 6)

  const { data, error } = await supabase

    .from("meal_plan")

    .select("*")

    .eq("user_id", userId)

    .gte("date", weekStart)

    .lte("date", weekEnd)

  if (error) {
    console.error("getMealPlan:", error.message)

    return []
  }

  // Merge persisted slots into the canonical 7x4 grid so the planner always

  // renders every day/meal-type cell regardless of how many rows exist.

  const byKey = new Map(
    (data ?? []).map((s) => [`${s.date}-${s.meal_type}`, s]),
  )

  const slots: MealPlanSlot[] = []

  for (let i = 0; i < DAYS.length; i++) {
    const date = addDays(weekStart, i)

    for (const meal_type of MEAL_TYPES) {
      const existing = byKey.get(`${date}-${meal_type}`)

      slots.push(
        existing
          ? { ...existing, servings: Number(existing.servings) || 1 }
          : {
              id: `${date}-${meal_type}`,

              user_id: userId,

              date,

              meal_type,

              meal_id: null,

              servings: 1,
            },
      )
    }
  }

  return slots
}

export async function updatePlanSlot(
  date: ISODate,

  mealType: MealType,

  mealId: string | null,

  servings = 1,
): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase.from("meal_plan").upsert(
    {
      user_id: userId,

      date,

      meal_type: mealType,

      meal_id: mealId,

      servings: Math.max(1, Math.round(servings)),
    },

    { onConflict: "user_id,date,meal_type" },
  )

  if (error) throw error
}

// ── Grocery List ──────────────────────────────────────────────────────────

type GroceryKeyable = {
  item_name: string

  unit: string
}

const groceryKey = (item: GroceryKeyable) =>
  `${item.item_name.toLowerCase().trim()}|${item.unit}`

export async function getGroceryList(
  weekStart: ISODate,
): Promise<GroceryItem[]> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("grocery_list")

    .select("*")

    .eq("user_id", userId)

    .eq("week_start", weekStart)

    .order("created_at", { ascending: true })

  if (error) {
    console.error("getGroceryList:", error.message)

    return []
  }

  return (data ?? []).map(mapGrocery)
}

/**
 * Canonical grocery requirement calculation for a week.
 *
 * Demand = sum of ingredient quantities across planned meals (scaled by each
 * slot's servings), grouped by (ingredient, unit). Comparison with inventory
 * only marks items already fully "in stock" as bought — it never changes
 * inventory quantities. Regeneration updates quantities in place and keeps:
 *   - purchased status on rows that still exist
 *   - manual (user-added) rows
 * Rows that are no longer required by the plan are removed.
 */

export async function generateGroceryList(
  weekStart: ISODate,
): Promise<GroceryItem[]> {
  const userId = await getUserId()

  const [plan, meals, inventory, existing] = await Promise.all([
    getMealPlan(weekStart),

    getMeals(),

    getInventory(),

    getGroceryList(weekStart),
  ])

  const inStockNames = new Set(
    inventory

      .filter((i) => i.stock_status === "in_stock")

      .map((i) => i.item_name.toLowerCase().trim()),
  )

  // Aggregate ingredients across all planned meals (servings-aware).

  const totals = new Map<string, IngredientTotal & { name: string }>()

  for (const slot of plan) {
    if (!slot.meal_id) continue

    const meal = meals.find((m) => m.id === slot.meal_id)

    if (!meal) continue

    const servings = slot.servings || 1

    for (const ing of meal.ingredients) {
      const key = `${ing.item_name.toLowerCase().trim()}|${ing.unit}`

      const existingTotal = totals.get(key)

      if (existingTotal) {
        existingTotal.quantity += ing.quantity * servings
      } else {
        totals.set(key, {
          name: ing.item_name.toLowerCase().trim(),

          quantity: ing.quantity * servings,

          unit: ing.unit,
        })
      }
    }
  }

  const desired = new Map(
    [...totals.entries()].map(([key, { name, quantity, unit }]) => [
      key,

      { name, quantity: Math.round(quantity * 100) / 100, unit },
    ]),
  )

  const planRows = existing.filter((g) => g.source === "plan")

  const existingByKey = new Map(planRows.map((g) => [groceryKey(g), g]))

  const updates: Array<{
    id: string

    quantity: number
  }> = []

  for (const [key, item] of desired) {
    const row = existingByKey.get(key)

    if (row && row.quantity !== item.quantity) {
      updates.push({ id: row.id, quantity: item.quantity })
    }
  }

  const staleIds = planRows

    .filter((g) => !desired.has(groceryKey(g)))

    .map((g) => g.id)

  if (staleIds.length) {
    const { error: delError } = await supabase

      .from("grocery_list")

      .delete()

      .in("id", staleIds)

    if (delError) throw delError
  }

  await Promise.all(
    updates.map(({ id, quantity }) =>
      supabase.from("grocery_list").update({ quantity }).eq("id", id),
    ),
  )

  const toInsert = [...desired.entries()]

    .filter(([key]) => !existingByKey.has(key))

    .map(([key, item]) => ({
      user_id: userId,

      week_start: weekStart,

      item_name: key.split("|")[0],

      quantity: item.quantity,

      unit: item.unit,

      source: "plan",

      is_bought: inStockNames.has(key.split("|")[0]),
    }))

  if (toInsert.length) {
    const { error } = await supabase.from("grocery_list").insert(toInsert)

    if (error) throw error
  }

  return getGroceryList(weekStart)
}

export async function addGroceryItem(
  weekStart: ISODate,

  item: {
    item_name: string

    quantity: number

    unit: string
  },
): Promise<GroceryItem> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("grocery_list")

    .insert({
      user_id: userId,

      week_start: weekStart,

      item_name: item.item_name.trim(),

      quantity: item.quantity,

      unit: item.unit,

      source: "manual",

      is_bought: false,
    })

    .select()

    .single()

  if (error) throw error

  return mapGrocery(data)
}

export async function updateGroceryItem(
  id: string,

  changes: { quantity?: number },
): Promise<void> {
  const patch: Record<string, unknown> = {}

  if (changes.quantity !== undefined) patch.quantity = changes.quantity

  if (!Object.keys(patch).length) return

  const { error } = await supabase

    .from("grocery_list")

    .update(patch)

    .eq("id", id)

  if (error) throw error
}

export async function removeGroceryItem(id: string): Promise<void> {
  const { error } = await supabase.from("grocery_list").delete().eq("id", id)

  if (error) throw error
}

export async function toggleGroceryItem(
  id: string,

  is_bought: boolean,
): Promise<void> {
  const { error } = await supabase

    .from("grocery_list")

    .update({ is_bought })

    .eq("id", id)

  if (error) throw error
}

export async function clearGroceryList(weekStart: ISODate): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase

    .from("grocery_list")

    .delete()

    .eq("user_id", userId)

    .eq("week_start", weekStart)

  if (error) throw error
}

// ── Fitness Profile ─────────────────────────────────────────────────────

function mapUserProfile(row: any): UserProfile {
  return {
    user_id: row.user_id,

    age: row.age,

    sex: row.sex,

    height_cm: Number(row.height_cm),

    weight_kg: Number(row.weight_kg),

    goal: row.goal,

    activity_level: row.activity_level,

    bmr_kcal: Number(row.bmr_kcal),

    tdee_kcal: Number(row.tdee_kcal),

    daily_calorie_target: Number(row.daily_calorie_target),

    protein_g_target: Number(row.protein_g_target),

    carbs_g_target: Number(row.carbs_g_target),

    fat_g_target: Number(row.fat_g_target),

    daily_activity_min: Number(row.daily_activity_min ?? 0),

    ai_notes: row.ai_notes,

    updated_at: row.updated_at,
  }
}

export async function getUserProfile(): Promise<UserProfile | null> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("user_profiles")

    .select("*")

    .eq("user_id", userId)

    .maybeSingle()

  if (error) {
    console.error("getUserProfile:", error.message)

    return null
  }

  return data ? mapUserProfile(data) : null
}

export async function saveUserProfile(
  profile: Omit<UserProfile, "user_id" | "updated_at">,
): Promise<UserProfile> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("user_profiles")

    .upsert(
      {
        user_id: userId,

        age: profile.age,

        sex: profile.sex,

        height_cm: profile.height_cm,

        weight_kg: profile.weight_kg,

        goal: profile.goal,

        activity_level: profile.activity_level,

        bmr_kcal: profile.bmr_kcal,

        tdee_kcal: profile.tdee_kcal,

        daily_calorie_target: profile.daily_calorie_target,

        protein_g_target: profile.protein_g_target,

        carbs_g_target: profile.carbs_g_target,

        fat_g_target: profile.fat_g_target,

        daily_activity_min: profile.daily_activity_min ?? 0,

        ai_notes: profile.ai_notes,

        updated_at: new Date().toISOString(),
      },

      { onConflict: "user_id" },
    )

    .select()

    .single()

  if (error) throw error

  return mapUserProfile(data)
}

// ── Health profile ─────────────────────────────────────────────────────────

export async function getHealthProfile(): Promise<HealthProfile | null> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("health_profiles")

    .select("profile")

    .eq("user_id", userId)

    .maybeSingle()

  if (error) throw new Error(`getHealthProfile: ${error.message}`)

  return data?.profile as HealthProfile | null ?? null
}

export async function saveHealthProfile(profile: HealthProfile): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase

    .from("health_profiles")

    .upsert(
      { user_id: userId, profile, updated_at: new Date().toISOString() },

      { onConflict: "user_id" },
    )

  if (error) throw new Error(`saveHealthProfile: ${error.message}`)
}

// ── Weight log ──────────────────────────────────────────────────────────

function mapWeightLog(row: any): WeightLogEntry {
  return {
    id: row.id,

    user_id: row.user_id,

    date: row.date,

    weight_kg: Number(row.weight_kg),
  }
}

export async function getWeightLogs(
  start: ISODate,

  end: ISODate,
): Promise<WeightLogEntry[]> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("weight_logs")

    .select("*")

    .eq("user_id", userId)

    .gte("date", start)

    .lte("date", end)

    .order("date", { ascending: true })

  if (error) {
    console.error("getWeightLogs:", error.message)

    return []
  }

  return (data ?? []).map(mapWeightLog)
}

/** Keeps `user_profiles.weight_kg` in step with the newest weigh-in. */

async function syncProfileWeightFromLogs(userId: string): Promise<void> {
  const { data, error } = await supabase

    .from("weight_logs")

    .select("weight_kg")

    .eq("user_id", userId)

    .order("date", { ascending: false })

    .limit(1)

  if (error || !data?.length) return

  await supabase

    .from("user_profiles")

    .update({ weight_kg: data[0].weight_kg })

    .eq("user_id", userId)
}

export async function addWeightLog(
  date: ISODate,

  weight_kg: number,
): Promise<WeightLogEntry> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("weight_logs")

    .upsert({ user_id: userId, date, weight_kg }, {
      onConflict: "user_id,date",
    })

    .select()

    .single()

  if (error) throw error

  await syncProfileWeightFromLogs(userId)

  return mapWeightLog(data)
}

export async function deleteWeightLog(id: string): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase

    .from("weight_logs")

    .delete()

    .eq("user_id", userId)

    .eq("id", id)

  if (error) throw error

  await syncProfileWeightFromLogs(userId)
}

// ── Weekly check-ins ─────────────────────────────────────────────────────

function mapWeeklyCheckin(row: any): WeeklyCheckin {
  return {
    id: row.id,

    user_id: row.user_id,

    week_start: row.week_start,

    weight_delta_kg:
      row.weight_delta_kg != null ? Number(row.weight_delta_kg) : null,

    avg_calories: row.avg_calories != null ? Number(row.avg_calories) : null,

    avg_protein_g: row.avg_protein_g != null ? Number(row.avg_protein_g) : null,

    activity_min: row.activity_min != null ? Number(row.activity_min) : null,

    rating: Number(row.rating),

    rating_label: row.rating_label ?? "",

    note: row.note ?? null,

    report: row.report ?? {},

    created_at: row.created_at,

    updated_at: row.updated_at,
  }
}

export async function getWeeklyCheckins(): Promise<WeeklyCheckin[]> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("weekly_checkins")

    .select("*")

    .eq("user_id", userId)

    .order("week_start", { ascending: false })

  if (error) {
    console.error("getWeeklyCheckins:", error.message)

    return []
  }

  return (data ?? []).map(mapWeeklyCheckin)
}

export async function getWeeklyCheckin(
  weekStart: ISODate,
): Promise<WeeklyCheckin | null> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("weekly_checkins")

    .select("*")

    .eq("user_id", userId)

    .eq("week_start", weekStart)

    .maybeSingle()

  if (error) {
    console.error("getWeeklyCheckin:", error.message)

    return null
  }

  return data ? mapWeeklyCheckin(data) : null
}

export async function saveWeeklyCheckin(
  checkin: Omit<WeeklyCheckin, "id" | "user_id" | "created_at" | "updated_at">,
): Promise<WeeklyCheckin> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("weekly_checkins")

    .upsert(
      {
        user_id: userId,

        week_start: checkin.week_start,

        weight_delta_kg: checkin.weight_delta_kg,

        avg_calories: checkin.avg_calories,

        avg_protein_g: checkin.avg_protein_g,

        activity_min: checkin.activity_min,

        rating: checkin.rating,

        rating_label: checkin.rating_label,

        note: checkin.note,

        report: checkin.report,

        updated_at: new Date().toISOString(),
      },

      { onConflict: "user_id,week_start" },
    )

    .select()

    .single()

  if (error) throw error

  return mapWeeklyCheckin(data)
}

export async function updateWeeklyCheckinNote(
  weekStart: ISODate,

  note: string,
): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase

    .from("weekly_checkins")

    .update({ note, updated_at: new Date().toISOString() })

    .eq("user_id", userId)

    .eq("week_start", weekStart)

  if (error) throw error
}

// ── Activity ─────────────────────────────────────────────────────────────

interface LegacyActivityNotes {
  name: string | null

  distanceKm: number | null

  intensity: Intensity | null

  notes: string | null
}

/**
 * Recover fields that addActivity folded into `notes` while migration 006 was
 * missing. Only unpacks the exact "Name · 5 km · moderate" layout, and only
 * when the first segment looks like an activity name (not a free-form note).
 */

function unpackLegacyActivityNotes(rawNotes: unknown): LegacyActivityNotes {
  const notes = typeof rawNotes === "string" ? rawNotes : ""

  if (!notes.trim()) {
    return { name: null, distanceKm: null, intensity: null, notes: null }
  }

  const [firstLine, ...rest] = notes.split(/\r?\n/)

  const parts = firstLine.split(/\s+·\s+/)

  const candidate = parts[0]?.trim() ?? ""

  let distanceKm: number | null = null

  let intensity: Intensity | null = null

  for (const part of parts.slice(1)) {
    const value = part.trim()

    const distanceMatch = /^(\d+(?:[.,]\d+)?)\s*km$/i.exec(value)

    if (distanceMatch) {
      const parsed = Number.parseFloat(distanceMatch[1].replace(",", "."))

      if (Number.isFinite(parsed) && parsed >= 0) distanceKm = parsed

      continue
    }

    const lower = value.toLowerCase()

    if (lower === "easy" || lower === "moderate" || lower === "vigorous") {
      intensity = lower
    }
  }

  const candidateIsValue =
    /^\d+(?:[.,]\d+)?\s*km$/i.test(candidate) ||
    ["easy", "moderate", "vigorous", "unknown"].includes(
      candidate.toLowerCase(),
    )

  const looksLikeSentence =
    /^(i|we|my|our|the|a|an)\b/i.test(candidate) || /[.!?]$/.test(candidate)

  const name =
    candidateIsValue || looksLikeSentence
      ? null
      : normalizeActivityName(candidate)

  const hasStructuredValue = distanceKm != null || intensity != null

  if (!name || (!isKnownActivityName(candidate) && !hasStructuredValue)) {
    return { name: null, distanceKm: null, intensity: null, notes }
  }

  return {
    name,

    distanceKm,

    intensity,

    notes: rest.join("\n").trim() || null,
  }
}

function mapActivity(row: any): Activity {
  const rawName = typeof row.name === "string" ? row.name.trim() : ""

  const storedName = rawName ? normalizeActivityName(rawName) : null

  const legacy = storedName ? null : unpackLegacyActivityNotes(row.notes)

  const hasStoredExtras =
    storedName != null ||
    row.distance_km != null ||
    row.intensity != null ||
    row.details != null

  return {
    id: row.id,

    user_id: row.user_id,

    date: row.date,

    activity_type: row.activity_type,

    duration_min: Number(row.duration_min),

    status: row.status,

    scheduled_time: row.scheduled_time ?? null,

    notes: hasStoredExtras ? (row.notes ?? null) : (legacy?.notes ?? null),

    // Added by migration 006; packed into notes when it was missing.

    name: storedName ?? legacy?.name ?? null,

    distance_km:
      row.distance_km != null
        ? Number(row.distance_km)
        : (legacy?.distanceKm ?? null),

    intensity: row.intensity ?? legacy?.intensity ?? null,

    details: row.details ?? null,

    feel: row.feel ?? null,

    shared_at: row.shared_at ?? null,
  }
}

/** PostgREST "column does not exist" → migration 006 has not been applied. */

function isMissingColumnError(error: {
  code?: string

  message?: string
}): boolean {
  if (error.code === "PGRST204") return true

  return /column .* (of relation .* )?does not exist|could not find the '/i.test(
    error.message ?? "",
  )
}

/**
 * When migration 006 is not applied yet, fold the universal fields into
 * `notes` so nothing the user typed is lost, and keep the row writable.
 * Layout: "Name · 5 km · moderate" first, then details, then notes.
 */

function packLegacyNotes(activity: Partial<Activity>): string | null {
  const head: string[] = []

  if (activity.name?.trim()) head.push(activity.name.trim())

  if (activity.distance_km != null) head.push(`${activity.distance_km} km`)

  if (activity.intensity && activity.intensity !== "unknown") {
    head.push(activity.intensity)
  }

  const body = [activity.details, activity.notes]

    .map((part) => part?.trim())

    .filter(Boolean)

    .join("\n")

  const packed = [head.join(" · "), body].filter(Boolean).join("\n")

  return packed || null
}

export async function getActivities(
  start: ISODate,

  end: ISODate,
): Promise<Activity[]> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("activities")

    .select("*")

    .eq("user_id", userId)

    .gte("date", start)

    .lte("date", end)

    .order("date", { ascending: true })

    .order("created_at", { ascending: true })

  if (error) {
    console.error("getActivities:", error.message)

    return []
  }

  return (data ?? []).map(mapActivity)
}

export async function addActivity(
  activity: Omit<Activity, "id" | "user_id">,
): Promise<Activity> {
  const userId = await getUserId()

  const fullRow = {
    user_id: userId,

    date: activity.date,

    activity_type: activity.activity_type,

    duration_min: activity.duration_min,

    status: activity.status,

    scheduled_time: activity.scheduled_time ?? null,

    notes: activity.notes ?? null,

    name: activity.name ?? null,

    distance_km: activity.distance_km ?? null,

    intensity: activity.intensity ?? null,

    details: activity.details ?? null,

    feel: activity.feel ?? null,

    shared_at: activity.shared_at ?? null,
  }

  let { data, error } = await supabase

    .from("activities")

    .insert(fullRow)

    .select()

    .single()

  if (error && isMissingColumnError(error)) {
    console.warn(
      "addActivity: migration 006 not applied — storing extras inside notes.",
    )
    ;({ data, error } = await supabase

      .from("activities")

      .insert({
        user_id: userId,

        date: activity.date,

        activity_type: activity.activity_type,

        duration_min: activity.duration_min,

        status: activity.status,

        scheduled_time: activity.scheduled_time ?? null,

        notes: packLegacyNotes(activity),
      })

      .select()

      .single())
  }

  if (error) throw error

  return mapActivity(data)
}

export async function updateActivity(
  id: string,

  changes: Partial<Omit<Activity, "id" | "user_id">>,
): Promise<void> {
  const patch: Record<string, unknown> = {}

  for (const key of [
    "date",

    "activity_type",

    "duration_min",

    "status",

    "scheduled_time",

    "notes",

    "name",

    "distance_km",

    "intensity",

    "details",

    "feel",

    "shared_at",
  ] as const) {
    if (changes[key] !== undefined) patch[key] = changes[key]
  }

  if (!Object.keys(patch).length) return

  let { error } = await supabase.from("activities").update(patch).eq("id", id)

  if (error && isMissingColumnError(error)) {
    // Migration 006 not applied — drop the new columns and keep the rest.

    for (const key of [
      "name",

      "distance_km",

      "intensity",

      "details",

      "feel",

      "shared_at",
    ]) {
      delete patch[key]
    }

    if (Object.keys(patch).length === 0) return
    ;({ error } = await supabase.from("activities").update(patch).eq("id", id))
  }

  if (error) throw error
}

export async function deleteActivity(id: string): Promise<void> {
  const { error } = await supabase.from("activities").delete().eq("id", id)

  if (error) throw error
}

// ── Home summary ─────────────────────────────────────────────────────────

export interface TodaySlot {
  date: ISODate

  meal_type: MealType

  meal: Meal | null

  servings: number
}

export interface HomeData {
  profile: UserProfile | null

  todaySlots: TodaySlot[]

  savedMeals: number

  inventory: {
    total: number

    inStock: number

    low: number

    out: number
  }

  grocery: {
    weekStart: ISODate

    total: number

    left: number
  }

  todayActivities: Activity[]

  /** Today's effective planner day (null when planner tables aren't ready). */

  todayWorkout: WorkoutDayView | null
}

/**
 * Everything the Home dashboard shows, assembled in one place so the page
 * never re-implements plan/inventory/grocery math.
 */

export async function getHomeData(date: ISODate): Promise<HomeData> {
  const weekStart = startOfWeek()

  const dayEnd = date

  const [profile, plan, meals, inventory, grocery, activities, workoutWeek] =
    await Promise.all([
      getUserProfile(),

      getMealPlan(weekStart),

      getMeals(),

      getInventory(),

      getGroceryList(weekStart),

      getActivities(date, dayEnd),

      getWorkoutWeek(startOfWeek(parseISODate(date))).catch((err) => {
        console.warn("getHomeData: workout planner unavailable", err)

        return null
      }),
    ])

  const todayWorkout =
    workoutWeek?.days.find((day) => day.date === date) ?? null

  const mealById = new Map(meals.map((m) => [m.id, m]))

  const todaySlots: TodaySlot[] = plan

    .filter((slot) => slot.date === date)

    .map((slot) => ({
      date: slot.date,

      meal_type: slot.meal_type,

      meal: slot.meal_id ? (mealById.get(slot.meal_id) ?? null) : null,

      servings: slot.servings || 1,
    }))

  const counts = inventory.reduce(
    (acc, item) => {
      acc[item.stock_status] += 1

      return acc
    },

    { in_stock: 0, low: 0, out: 0 } as Record<StockStatus, number>,
  )

  return {
    profile,

    todaySlots,

    savedMeals: meals.length,

    inventory: {
      total: inventory.length,

      inStock: counts.in_stock,

      low: counts.low,

      out: counts.out,
    },

    grocery: {
      weekStart,

      total: grocery.length,

      left: grocery.filter((g) => !g.is_bought).length,
    },

    todayActivities: activities,

    todayWorkout,
  }
}

// ── Dashboard Summary ────────────────────────────────────────────────────

export async function getDashboardSummary(
  weekStart: ISODate = startOfWeek(),
): Promise<DashboardSummary> {
  const [meals, inventory, plan, grocery, profile] = await Promise.all([
    getMeals(),

    getInventory(),

    getMealPlan(weekStart),

    getGroceryList(weekStart),

    getUserProfile(),
  ])

  const mealById = new Map(meals.map((m) => [m.id, m]))

  const plannedSlots = plan.filter(
    (slot) => slot.meal_id && mealById.has(slot.meal_id),
  )

  const week: DayCalories[] = DAYS.map((day, i) => {
    const date = addDays(weekStart, i)

    const daySlots = plannedSlots.filter((slot) => slot.date === date)

    return {
      day,

      plannedKcal: daySlots.reduce(
        (sum, slot) =>
          sum +
          (mealById.get(slot.meal_id!)?.calories ?? 0) * (slot.servings || 1),

        0,
      ),

      slots: daySlots.length,
    }
  })

  const plannedKcalTotal = week.reduce((sum, d) => sum + d.plannedKcal, 0)

  const weekAvgKcal = week.length
    ? Math.round(plannedKcalTotal / week.length)
    : 0

  const macroSum = plannedSlots.reduce(
    (acc, slot) => {
      const meal = mealById.get(slot.meal_id!)

      const servings = slot.servings || 1

      acc.protein_g += meal ? meal.protein_g * servings : 0

      acc.carbs_g += meal ? meal.carbs_g * servings : 0

      acc.fat_g += meal ? meal.fat_g * servings : 0

      return acc
    },

    { protein_g: 0, carbs_g: 0, fat_g: 0 },
  )

  const weekMacros: MacroTotals | null = plannedSlots.length
    ? {
        protein_g: Math.round(macroSum.protein_g),

        carbs_g: Math.round(macroSum.carbs_g),

        fat_g: Math.round(macroSum.fat_g),
      }
    : null

  const uniqueIngredients = new Set<string>()

  for (const meal of meals) {
    for (const ing of meal.ingredients) {
      uniqueIngredients.add(ing.item_name.trim().toLowerCase())
    }
  }

  const inventoryCounts = inventory.reduce(
    (acc, item) => {
      acc[item.stock_status] = (acc[item.stock_status] ?? 0) + 1

      return acc
    },

    {} as Record<StockStatus, number>,
  )

  return {
    meals: meals.length,

    uniqueIngredients: uniqueIngredients.size,

    inStock: inventoryCounts.in_stock ?? 0,

    lowStock: inventoryCounts.low ?? 0,

    outOfStock: inventoryCounts.out ?? 0,

    plannedSlots: plan.filter((slot) => slot.meal_id).length,

    groceryTotal: grocery.length,

    groceryBought: grocery.filter((g) => g.is_bought).length,

    groceryLeft: grocery.filter((g) => !g.is_bought).length,

    week,

    weekAvgKcal,

    targetKcal: profile?.daily_calorie_target ?? null,

    weekMacros,

    dailyMacroTarget: profile
      ? {
          protein_g: profile.protein_g_target,

          carbs_g: profile.carbs_g_target,

          fat_g: profile.fat_g_target,
        }
      : null,

    profile,
  }
}

/* ── Community: profiles, friendships, feed ────────────────────────── */

function mapAppProfile(row: any): AppProfile {
  return {
    id: row.id,

    display_name: row.display_name ?? "",

    handle: row.handle ?? "",

    bio: row.bio ?? "",
  }
}

function mapFeedPost(
  row: any,

  likedIds: Set<string>,

  authors: Map<string, AppProfile>,
): FeedPost {
  return {
    id: row.id,

    author_id: row.author_id,

    kind: row.kind as PostKind,

    description: row.description ?? "",

    content: row.content ?? "",

    snapshot: row.snapshot ?? {},

    created_at: row.created_at,

    author: authors.get(row.author_id) ?? {
      id: row.author_id,

      display_name: "",

      handle: "member",

      bio: "",
    },

    likes: row.post_likes?.[0]?.count ?? 0,

    likedByMe: likedIds.has(row.id),

    comments: row.post_comments?.[0]?.count ?? 0,
  }
}

/** Fetch (or lazily create) the signed-in user's public community profile. */

export async function getOrCreateAppProfile(): Promise<AppProfile> {
  const userId = await getUserId()

  const { data: existing, error: selErr } = await supabase

    .from("app_profiles")

    .select("*")

    .eq("id", userId)

    .maybeSingle()

  if (selErr) throw new Error(`getOrCreateAppProfile: ${selErr.message}`)

  if (existing) return mapAppProfile(existing)

  const handle = `user_${userId.replace(/-/g, "").slice(0, 8)}`

  const { data: created, error: insErr } = await supabase

    .from("app_profiles")

    .insert({
      id: userId,

      display_name: "",

      handle,

      bio: "",
    })

    .select("*")

    .single()

  if (created) return mapAppProfile(created)

  // Insert raced or failed (e.g. handle taken) — re-read if the row exists.

  const { data: again } = await supabase

    .from("app_profiles")

    .select("*")

    .eq("id", userId)

    .maybeSingle()

  if (again) return mapAppProfile(again)

  throw new Error(
    `getOrCreateAppProfile: ${insErr?.message ?? "insert failed"}`,
  )
}

export async function saveAppProfile(changes: {
  display_name?: string

  handle?: string

  bio?: string
}): Promise<AppProfile> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("app_profiles")

    .update({
      ...changes,

      updated_at: new Date().toISOString(),
    })

    .eq("id", userId)

    .select("*")

    .single()

  if (error) throw new Error(`saveAppProfile: ${error.message}`)

  return mapAppProfile(data)
}

export async function searchAppProfiles(query: string): Promise<AppProfile[]> {
  const userId = await getUserId()

  const q = query

    .trim()

    .toLowerCase()

    .replace(/[^a-z0-9_-]/g, "")

  if (q.length < 2) return []

  const { data, error } = await supabase

    .from("app_profiles")

    .select("*")

    .neq("id", userId)

    .or(`handle.ilike.%${q}%,display_name.ilike.%${q}%`)

    .limit(8)

  if (error) {
    console.error("searchAppProfiles:", error.message)

    return []
  }

  return (data ?? []).map(mapAppProfile)
}

/** Exact handle lookup (case-insensitive) for the "add a friend" box. */

export async function getAppProfileByHandle(
  handle: string,
): Promise<AppProfile | null> {
  const userId = await getUserId()

  const clean = handle.trim().toLowerCase().replace(/^@/, "")

  if (!clean) return null

  const { data, error } = await supabase

    .from("app_profiles")

    .select("*")

    .eq("handle", clean)

    .neq("id", userId)

    .maybeSingle()

  if (error) {
    console.error("getAppProfileByHandle:", error.message)

    return null
  }

  return data ? mapAppProfile(data) : null
}

async function fetchFriendshipRows(): Promise<Friendship[]> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("friendships")

    .select("*")

    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)

    .order("created_at", { ascending: true })

  if (error) throw new Error(`fetchFriendshipRows: ${error.message}`)

  return (data ?? []) as Friendship[]
}

/** App profiles for a list of user ids (single batched query). */

async function attachProfiles(ids: string[]): Promise<Map<string, AppProfile>> {
  const unique = [...new Set(ids)]

  const map = new Map<string, AppProfile>()

  if (unique.length === 0) return map

  const { data, error } = await supabase

    .from("app_profiles")

    .select("*")

    .in("id", unique)

  if (error) throw new Error(`attachProfiles: ${error.message}`)

  for (const row of data ?? []) {
    const profile = mapAppProfile(row)

    map.set(profile.id, profile)
  }

  return map
}

/** Peer profiles for a list of friendship rows (single batched query). */

async function attachPeers(
  rows: Friendship[],
): Promise<Map<string, AppProfile>> {
  if (rows.length === 0) return new Map()

  const peerIds = [
    ...new Set(
      rows.map((r) => r.requester_id).concat(rows.map((r) => r.addressee_id)),
    ),
  ]

  return attachProfiles(peerIds)
}

function toFriendRow(
  friendship: Friendship,

  userId: string,

  peers: Map<string, AppProfile>,
): FriendRow {
  const requesterIsMe = friendship.requester_id === userId

  const peerId = requesterIsMe
    ? friendship.addressee_id
    : friendship.requester_id

  return {
    id: friendship.id,

    status: friendship.status,

    created_at: friendship.created_at,

    requester_is_me: requesterIsMe,

    peer: peers.get(peerId) ?? {
      id: peerId,

      display_name: "",

      handle: "member",

      bio: "",
    },
  }
}

export async function getFriendships(): Promise<{
  friends: FriendRow[]

  incoming: FriendRow[]

  outgoing: FriendRow[]
}> {
  const userId = await getUserId()

  const rows = await fetchFriendshipRows()

  const peers = await attachPeers(rows)

  const mapped = rows.map((r) => toFriendRow(r, userId, peers))

  return {
    friends: mapped.filter((r) => r.status === "accepted"),

    incoming: mapped.filter(
      (r) => r.status === "pending" && !r.requester_is_me,
    ),

    outgoing: mapped.filter((r) => r.status === "pending" && r.requester_is_me),
  }
}

/** Number of pending incoming requests (for the Community nav badge). */

export async function getIncomingRequestCount(): Promise<number> {
  const userId = await getUserId()

  const { count, error } = await supabase

    .from("friendships")

    .select("id", { count: "exact", head: true })

    .eq("addressee_id", userId)

    .eq("status", "pending")

  if (error) {
    console.error("getIncomingRequestCount:", error.message)

    return 0
  }

  return count ?? 0
}

export async function sendFriendRequest(targetId: string): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase.from("friendships").insert({
    requester_id: userId,

    addressee_id: targetId,

    status: "pending",
  })

  if (error) throw new Error(`sendFriendRequest: ${error.message}`)
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  const { error } = await supabase

    .from("friendships")

    .update({
      status: "accepted",

      accepted_at: new Date().toISOString(),
    })

    .eq("id", friendshipId)

  if (error) throw new Error(`acceptFriendRequest: ${error.message}`)
}

/** Decline an incoming request, cancel an outgoing one, or remove a friend. */

export async function deleteFriendship(friendshipId: string): Promise<void> {
  const { error } = await supabase

    .from("friendships")

    .delete()

    .eq("id", friendshipId)

  if (error) throw new Error(`deleteFriendship: ${error.message}`)
}

/** Feed: my posts + accepted friends', newest first, with counts. */

export async function getFeed(): Promise<FeedPost[]> {
  const userId = await getUserId()

  const { data: fRows, error: fErr } = await supabase

    .from("friendships")

    .select("requester_id, addressee_id, status")

    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)

    .eq("status", "accepted")

  if (fErr) throw new Error(`getFeed: ${fErr.message}`)

  const friendIds = (fRows ?? []).map((r) =>
    r.requester_id === userId ? r.addressee_id : r.requester_id,
  )

  const authorIds = [userId, ...friendIds]

  const { data, error } = await supabase

    .from("posts")

    .select("*, post_likes(count), post_comments(count)")

    .in("author_id", authorIds)

    .order("created_at", { ascending: false })

    .limit(50)

  if (error) throw new Error(`getFeed: ${error.message}`)

  const posts = data ?? []

  const postIds = posts.map((p) => p.id)

  const likedIds = new Set<string>()

  if (postIds.length > 0) {
    const { data: myLikes } = await supabase

      .from("post_likes")

      .select("post_id")

      .eq("user_id", userId)

      .in("post_id", postIds)

    for (const row of myLikes ?? []) likedIds.add(row.post_id)
  }

  const authors = await attachProfiles(posts.map((p) => p.author_id))

  return posts.map((row) => mapFeedPost(row, likedIds, authors))
}

export async function createPost(post: {
  kind: PostKind

  description: string

  content: string

  snapshot: PostSnapshot
}): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase.from("posts").insert({
    author_id: userId,

    kind: post.kind,

    description: post.description,

    content: post.content,

    snapshot: post.snapshot,
  })

  if (error) throw new Error(`createPost: ${error.message}`)
}

export async function deletePost(postId: string): Promise<void> {
  const { error } = await supabase.from("posts").delete().eq("id", postId)

  if (error) throw new Error(`deletePost: ${error.message}`)
}

export async function togglePostLike(
  postId: string,

  liked: boolean,
): Promise<void> {
  const userId = await getUserId()

  if (liked) {
    const { error } = await supabase.from("post_likes").upsert(
      {
        post_id: postId,

        user_id: userId,
      },

      {
        onConflict: "post_id,user_id",

        ignoreDuplicates: true,
      },
    )

    if (error) throw new Error(`togglePostLike: ${error.message}`)
  } else {
    const { error } = await supabase

      .from("post_likes")

      .delete()

      .eq("post_id", postId)

      .eq("user_id", userId)

    if (error) throw new Error(`togglePostLike: ${error.message}`)
  }
}

export async function addPostComment(
  postId: string,

  content: string,
): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase.from("post_comments").insert({
    post_id: postId,

    author_id: userId,

    content,
  })

  if (error) throw new Error(`addPostComment: ${error.message}`)
}

export async function getPostComments(postId: string): Promise<FeedComment[]> {
  const { data, error } = await supabase

    .from("post_comments")

    .select("*")

    .eq("post_id", postId)

    .order("created_at", { ascending: true })

    .limit(100)

  if (error) throw new Error(`getPostComments: ${error.message}`)

  const rows = data ?? []

  const authors = await attachProfiles(rows.map((r) => r.author_id))

  return rows.map((row) => ({
    id: row.id,

    post_id: row.post_id,

    author_id: row.author_id,

    content: row.content,

    created_at: row.created_at,

    author: authors.get(row.author_id) ?? {
      id: row.author_id,

      display_name: "",

      handle: "member",

      bio: "",
    },
  }))
}

/* ── Group activity plans ─────────────────────────────────────────────── */

function mapPlanParticipant(
  row: any,

  profiles: Map<string, AppProfile>,
): PlanParticipant {
  return {
    id: row.id,

    plan_id: row.plan_id,

    user_id: row.user_id,

    rsvp: row.rsvp as RsvpStatus,

    activity_id: row.activity_id ?? null,

    profile: profiles.get(row.user_id) ?? {
      id: row.user_id,

      display_name: "",

      handle: "member",

      bio: "",
    },
  }
}

/** Plans I created or was invited to, soonest first, with full participants. */

export async function getPlans(): Promise<ActivityPlan[]> {
  const userId = await getUserId()

  const { data: myParts, error: myErr } = await supabase

    .from("plan_participants")

    .select("plan_id")

    .eq("user_id", userId)

  if (myErr) throw new Error(`getPlans: ${myErr.message}`)

  const myPlanIds = new Set((myParts ?? []).map((p) => p.plan_id))

  const { data: created, error: createdErr } = await supabase

    .from("activity_plans")

    .select("*")

    .eq("creator_id", userId)

  if (createdErr) throw new Error(`getPlans: ${createdErr.message}`)

  const rows = created ?? []

  const seen = new Set(rows.map((p) => p.id))

  const missing = [...myPlanIds].filter((id) => !seen.has(id))

  if (missing.length > 0) {
    const { data: invited, error: invErr } = await supabase

      .from("activity_plans")

      .select("*")

      .in("id", missing)

    if (invErr) throw new Error(`getPlans: ${invErr.message}`)

    rows.push(...(invited ?? []))
  }

  rows.sort(
    (a, b) =>
      a.plan_date.localeCompare(b.plan_date) ||
      (b.created_at ?? "").localeCompare(a.created_at ?? ""),
  )

  if (rows.length === 0) return []

  const planIds = rows.map((p) => p.id)

  const { data: participants, error: pErr } = await supabase

    .from("plan_participants")

    .select("*")

    .in("plan_id", planIds)

  if (pErr) throw new Error(`getPlans: ${pErr.message}`)

  const userIds = new Set<string>()

  for (const row of rows) userIds.add(row.creator_id)

  for (const row of participants ?? []) userIds.add(row.user_id)

  const profiles = await attachProfiles([...userIds])

  const byPlan = new Map<string, PlanParticipant[]>()

  for (const row of participants ?? []) {
    const list = byPlan.get(row.plan_id) ?? []

    list.push(mapPlanParticipant(row, profiles))

    byPlan.set(row.plan_id, list)
  }

  return rows.map((row) => {
    const parts = byPlan.get(row.id) ?? []

    const me = parts.find((p) => p.user_id === userId)

    return {
      id: row.id,

      creator_id: row.creator_id,

      title: row.title,

      activity_type: row.activity_type ?? "other",

      plan_date: row.plan_date,

      plan_time: row.plan_time ?? null,

      location: row.location ?? null,

      details: row.details ?? null,

      duration_min: row.duration_min ?? 60,

      created_at: row.created_at,

      creator: profiles.get(row.creator_id) ?? {
        id: row.creator_id,

        display_name: "",

        handle: "member",

        bio: "",
      },

      participants: parts,

      myRsvp: me?.rsvp ?? "invited",
    }
  })
}

export interface CreatePlanInput {
  title: string

  activity_type: Activity["activity_type"]

  plan_date: string

  plan_time?: string | null

  location?: string | null

  details?: string | null

  duration_min?: number
}

export async function createPlan(
  input: CreatePlanInput,

  inviteeIds: string[],
): Promise<void> {
  const userId = await getUserId()

  const { data: plan, error } = await supabase

    .from("activity_plans")

    .insert({
      creator_id: userId,

      title: input.title,

      activity_type: input.activity_type,

      plan_date: input.plan_date,

      plan_time: input.plan_time ?? null,

      location: input.location ?? null,

      details: input.details ?? null,

      duration_min: input.duration_min ?? 60,
    })

    .select("id")

    .single()

  if (error) throw new Error(`createPlan: ${error.message}`)

  const participantRows = [
    { plan_id: plan.id, user_id: userId, rsvp: "going" },

    ...inviteeIds.map((id) => ({
      plan_id: plan.id,

      user_id: id,

      rsvp: "invited",
    })),
  ]

  const { data: inserted, error: insErr } = await supabase

    .from("plan_participants")

    .insert(participantRows)

    .select("id,user_id,rsvp")

  if (insErr) throw new Error(`createPlan: ${insErr.message}`)

  // The creator is automatically "going" — mirror the RSVP sync so the

  // planned activity also lands in their own Activity log.

  const creatorRow = (inserted ?? []).find((p) => p.user_id === userId)

  if (creatorRow) {
    try {
      const act = await addActivity({
        date: input.plan_date,

        activity_type: input.activity_type,

        duration_min: input.duration_min ?? 60,

        status: "planned",

        scheduled_time: input.plan_time ?? null,

        notes: `Group plan: ${input.title}`,

        name: input.title,
      })

      await supabase

        .from("plan_participants")

        .update({ activity_id: act.id })

        .eq("id", creatorRow.id)
    } catch (err) {
      console.error("createPlan: activity sync failed", err)
    }
  }
}

export async function updatePlan(
  id: string,

  changes: Partial<CreatePlanInput>,
): Promise<void> {
  const patch: Record<string, unknown> = {}

  if (changes.title !== undefined) patch.title = changes.title

  if (changes.activity_type !== undefined)
    patch.activity_type = changes.activity_type

  if (changes.plan_date !== undefined) patch.plan_date = changes.plan_date

  if (changes.plan_time !== undefined) patch.plan_time = changes.plan_time

  if (changes.location !== undefined) patch.location = changes.location

  if (changes.details !== undefined) patch.details = changes.details

  if (changes.duration_min !== undefined)
    patch.duration_min = changes.duration_min

  if (Object.keys(patch).length === 0) return

  const { error } = await supabase

    .from("activity_plans")

    .update(patch)

    .eq("id", id)

  if (error) throw new Error(`updatePlan: ${error.message}`)
}

export async function deletePlan(id: string): Promise<void> {
  const { error } = await supabase.from("activity_plans").delete().eq("id", id)

  if (error) throw new Error(`deletePlan: ${error.message}`)
}

export async function inviteToPlan(
  planId: string,

  userIds: string[],
): Promise<void> {
  const rows = userIds.map((id) => ({
    plan_id: planId,

    user_id: id,

    rsvp: "invited",
  }))

  const { error } = await supabase.from("plan_participants").upsert(rows, {
    onConflict: "plan_id,user_id",

    ignoreDuplicates: true,
  })

  if (error) throw new Error(`inviteToPlan: ${error.message}`)
}

/** Update my RSVP. Returns the updated participant row (with activity_id). */

export async function setPlanRsvp(
  planId: string,

  rsvp: RsvpStatus,
): Promise<PlanParticipant> {
  const userId = await getUserId()

  const { data, error } = await supabase

    .from("plan_participants")

    .update({ rsvp, updated_at: new Date().toISOString() })

    .eq("plan_id", planId)

    .eq("user_id", userId)

    .select("*")

    .single()

  if (error) throw new Error(`setPlanRsvp: ${error.message}`)

  const profiles = await attachProfiles([userId])

  return mapPlanParticipant(data, profiles)
}

export async function setPlanParticipantActivity(
  participantId: string,

  activityId: string | null,
): Promise<void> {
  const { error } = await supabase

    .from("plan_participants")

    .update({ activity_id: activityId, updated_at: new Date().toISOString() })

    .eq("id", participantId)

  if (error) throw new Error(`setPlanParticipantActivity: ${error.message}`)
}

export async function leavePlan(planId: string): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase

    .from("plan_participants")

    .delete()

    .eq("plan_id", planId)

    .eq("user_id", userId)

  if (error) throw new Error(`leavePlan: ${error.message}`)
}

export async function getPlanComments(planId: string): Promise<PlanComment[]> {
  const { data, error } = await supabase

    .from("plan_comments")

    .select("*")

    .eq("plan_id", planId)

    .order("created_at", { ascending: true })

    .limit(100)

  if (error) throw new Error(`getPlanComments: ${error.message}`)

  const rows = data ?? []

  const authors = await attachProfiles(rows.map((r) => r.author_id))

  return rows.map((row) => ({
    id: row.id,

    plan_id: row.plan_id,

    author_id: row.author_id,

    content: row.content,

    created_at: row.created_at,

    author: authors.get(row.author_id) ?? {
      id: row.author_id,

      display_name: "",

      handle: "member",

      bio: "",
    },
  }))
}

export async function addPlanComment(
  planId: string,

  content: string,
): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase.from("plan_comments").insert({
    plan_id: planId,

    author_id: userId,

    content,
  })

  if (error) throw new Error(`addPlanComment: ${error.message}`)
}

/* ── Workout planner ────────────────────────────────────────────────── */

const WORKOUT_MIGRATION_HINT =
  "Workout planner tables are missing — run supabase/migrations/020_workout_planner.sql in the Supabase SQL editor."

function isMissingWorkoutTable(error: {
  code?: string | null
  message?: string | null
}): boolean {
  if (!error) return false
  if (error.code === "42P01" || error.code === "PGRST205") return true
  const message = error.message ?? ""
  return /schema cache/i.test(message) && /(exercises|workout_)/i.test(message)
}

function workoutError(
  error: { code?: string | null; message?: string | null },
  context: string,
): Error {
  if (isMissingWorkoutTable(error)) return new Error(WORKOUT_MIGRATION_HINT)
  return new Error(`${context}: ${error.message ?? "request failed"}`)
}

function mapExercise(row: any): Exercise {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    category: row.category,
    equipment: row.equipment,
    default_sets: Number(row.default_sets),
    default_reps: row.default_reps ?? "10",
    notes: row.notes ?? null,
    created_at: row.created_at,
  }
}

function mapWorkoutSession(row: any): WorkoutSession {
  return {
    id: row.id,
    user_id: row.user_id,
    date: row.date,
    focus_key: row.focus_key as WorkoutFocusKey,
    duration_min: Number(row.duration_min),
    status: row.status as WorkoutSessionStatus,
    feel: (row.feel ?? null) as Feel | null,
    notes: row.notes ?? null,
    activity_id: row.activity_id ?? null,
  }
}

function mapItemRow(row: any, exercise: Exercise | null): WorkoutItemView {
  return {
    id: row.id,
    session_id: row.session_id,
    exercise_id: row.exercise_id,
    sets: Number(row.sets),
    reps: row.reps ?? "10",
    weight_kg: row.weight_kg != null ? Number(row.weight_kg) : null,
    is_completed: Boolean(row.is_completed),
    position: Number(row.position ?? 0),
    exercise,
  }
}

/** Monday = 0 … Sunday = 6, matching WORKOUT day indices. */
function weekdayIndex(date: ISODate): number {
  const [y, m, d] = date.split("-").map(Number)
  return (new Date(y, m - 1, d).getDay() + 6) % 7
}

function normalizeSets(value: number | undefined, fallback = 3): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(1, Math.round(n))
}

function normalizeReps(value: string | undefined, fallback = "10"): string {
  const trimmed = (value ?? "").trim()
  return trimmed || fallback
}

export type ExerciseInput = Pick<
  Exercise,
  "name" | "category" | "equipment" | "default_sets" | "default_reps" | "notes"
>

export async function getExercises(): Promise<Exercise[]> {
  const userId = await getUserId()

  const { data, error } = await supabase
    .from("exercises")
    .select("*")
    .eq("user_id", userId)
    .order("category", { ascending: true })
    .order("name", { ascending: true })

  if (error) throw workoutError(error, "getExercises")

  return (data ?? []).map(mapExercise)
}

export async function addExercise(input: ExerciseInput): Promise<Exercise> {
  const userId = await getUserId()
  const name = input.name.trim()
  if (!name) throw new Error("addExercise: name is required.")

  const { data, error } = await supabase
    .from("exercises")
    .insert({
      user_id: userId,
      name,
      category: input.category,
      equipment: input.equipment,
      default_sets: normalizeSets(input.default_sets),
      default_reps: normalizeReps(input.default_reps),
      notes: input.notes?.trim() || null,
    })
    .select("*")
    .single()

  if (error) throw workoutError(error, "addExercise")

  return mapExercise(data)
}

/** Insert the starter menu, skipping any move the user already has by name. */
export async function addStarterExercises(): Promise<Exercise[]> {
  const userId = await getUserId()
  const existing = await getExercises()
  const have = new Set(
    existing.map((exercise) => exercise.name.trim().toLowerCase()),
  )

  const rows = STARTER_EXERCISES.filter(
    (exercise) => !have.has(exercise.name.trim().toLowerCase()),
  ).map((exercise) => ({
    user_id: userId,
    name: exercise.name,
    category: exercise.category,
    equipment: exercise.equipment,
    default_sets: exercise.default_sets,
    default_reps: exercise.default_reps,
    notes: exercise.notes,
  }))

  if (rows.length === 0) return []

  const { data, error } = await supabase
    .from("exercises")
    .insert(rows)
    .select("*")

  if (error) throw workoutError(error, "addStarterExercises")

  return (data ?? []).map(mapExercise)
}

export async function updateExercise(
  id: string,
  changes: Partial<ExerciseInput>,
): Promise<void> {
  const userId = await getUserId()
  const patch: Record<string, unknown> = {}

  if (changes.name !== undefined) {
    const name = changes.name.trim()
    if (!name) throw new Error("updateExercise: name is required.")
    patch.name = name
  }
  if (changes.category !== undefined) patch.category = changes.category
  if (changes.equipment !== undefined) patch.equipment = changes.equipment
  if (changes.default_sets !== undefined) {
    patch.default_sets = normalizeSets(changes.default_sets)
  }
  if (changes.default_reps !== undefined) {
    patch.default_reps = normalizeReps(changes.default_reps)
  }
  if (changes.notes !== undefined) {
    patch.notes = changes.notes?.trim() || null
  }

  if (Object.keys(patch).length === 0) return

  const { error } = await supabase
    .from("exercises")
    .update(patch)
    .eq("id", id)
    .eq("user_id", userId)

  if (error) throw workoutError(error, "updateExercise")
}

/** Removes the move from the menu and from every session item (cascade). */
export async function deleteExercise(id: string): Promise<void> {
  const userId = await getUserId()

  const { error } = await supabase
    .from("exercises")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)

  if (error) throw workoutError(error, "deleteExercise")
}

async function workoutTemplateFocus(
  userId: string,
  dayIndex: number,
): Promise<WorkoutFocusKey> {
  const { data, error } = await supabase
    .from("workout_split_days")
    .select("focus_key")
    .eq("user_id", userId)
    .eq("day_of_week", dayIndex)
    .maybeSingle()

  if (error) throw workoutError(error, "workoutTemplateFocus")

  return (data?.focus_key ??
    DEFAULT_WORKOUT_SPLIT[dayIndex] ??
    "rest") as WorkoutFocusKey
}

export async function getWorkoutSplitDays(): Promise<WorkoutSplitDay[]> {
  const userId = await getUserId()

  const { data, error } = await supabase
    .from("workout_split_days")
    .select("*")
    .eq("user_id", userId)

  if (error) throw workoutError(error, "getWorkoutSplitDays")

  return (data ?? [])
    .map((row: any) => ({
      user_id: row.user_id as string,
      day_of_week: Number(row.day_of_week),
      focus_key: row.focus_key as WorkoutFocusKey,
      updated_at: row.updated_at,
    }))
    .sort((a, b) => a.day_of_week - b.day_of_week)
}

/**
 * Change one weekday's recurring focus. Setting it to rest also clears any
 * still-planned sessions on that weekday so they don't linger as stale picks.
 */
export async function updateWorkoutSplitDay(
  dayOfWeek: number,
  focusKey: WorkoutFocusKey,
): Promise<void> {
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    throw new Error("updateWorkoutSplitDay: invalid weekday.")
  }
  const userId = await getUserId()

  const { error } = await supabase.from("workout_split_days").upsert(
    {
      user_id: userId,
      day_of_week: dayOfWeek,
      focus_key: focusKey,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,day_of_week" },
  )

  if (error) throw workoutError(error, "updateWorkoutSplitDay")

  if (focusKey !== "rest") return

  const { data: planned, error: listError } = await supabase
    .from("workout_sessions")
    .select("id, date")
    .eq("user_id", userId)
    .eq("status", "planned")

  if (listError) throw workoutError(listError, "updateWorkoutSplitDay")

  const ids = (planned ?? [])
    .filter((row: any) => weekdayIndex(row.date) === dayOfWeek)
    .map((row: any) => row.id as string)

  if (ids.length === 0) return

  const { error: deleteError } = await supabase
    .from("workout_sessions")
    .delete()
    .in("id", ids)

  if (deleteError) throw workoutError(deleteError, "updateWorkoutSplitDay")
}

/**
 * One week of the planner: template focus for free days, persisted picks for
 * planned days, and the stored snapshot for completed days. `usage` maps an
 * exercise id to the most recent date it was completed (drives rotation).
 */
export async function getWorkoutWeek(
  weekStart: ISODate,
): Promise<WorkoutWeek> {
  const userId = await getUserId()
  const weekEnd = addDays(weekStart, 6)

  const [splitRes, sessionsRes, completedRes] = await Promise.all([
    supabase.from("workout_split_days").select("*").eq("user_id", userId),
    supabase
      .from("workout_sessions")
      .select("*")
      .eq("user_id", userId)
      .gte("date", weekStart)
      .lte("date", weekEnd),
    supabase
      .from("workout_sessions")
      .select("id, date")
      .eq("user_id", userId)
      .eq("status", "completed"),
  ])

  const firstError = splitRes.error ?? sessionsRes.error ?? completedRes.error
  if (firstError) throw workoutError(firstError, "getWorkoutWeek")

  const sessions = (sessionsRes.data ?? []).map(mapWorkoutSession)
  const sessionIds = sessions.map((session) => session.id)

  let itemRows: any[] = []
  if (sessionIds.length > 0) {
    const { data, error } = await supabase
      .from("workout_session_items")
      .select("*")
      .in("session_id", sessionIds)
      .order("position", { ascending: true })

    if (error) throw workoutError(error, "getWorkoutWeek")
    itemRows = data ?? []
  }

  const exerciseIds = [
    ...new Set(itemRows.map((row: any) => row.exercise_id as string)),
  ]
  const exerciseById = new Map<string, Exercise>()
  if (exerciseIds.length > 0) {
    const { data, error } = await supabase
      .from("exercises")
      .select("*")
      .in("id", exerciseIds)

    if (error) throw workoutError(error, "getWorkoutWeek")
    for (const row of data ?? []) {
      const exercise = mapExercise(row)
      exerciseById.set(exercise.id, exercise)
    }
  }

  const itemsBySession = new Map<string, WorkoutItemView[]>()
  for (const row of itemRows) {
    const view = mapItemRow(row, exerciseById.get(row.exercise_id) ?? null)
    const list = itemsBySession.get(view.session_id) ?? []
    list.push(view)
    itemsBySession.set(view.session_id, list)
  }
  for (const list of itemsBySession.values()) {
    list.sort((a, b) => a.position - b.position)
  }

  const completed = completedRes.data ?? []
  const completedIds = completed.map((row: any) => row.id as string)
  const dateBySession = new Map<string, ISODate>(
    completed.map((row: any) => [row.id as string, row.date as ISODate]),
  )
  const usage: Record<string, ISODate> = {}

  if (completedIds.length > 0) {
    const { data, error } = await supabase
      .from("workout_session_items")
      .select("session_id, exercise_id")
      .in("session_id", completedIds)

    if (error) throw workoutError(error, "getWorkoutWeek")
    for (const row of data ?? []) {
      const date = dateBySession.get(row.session_id)
      if (!date) continue
      const previous = usage[row.exercise_id]
      if (!previous || date > previous) usage[row.exercise_id] = date
    }
  }

  const splitByDay = new Map<number, WorkoutFocusKey>()
  for (const row of splitRes.data ?? []) {
    splitByDay.set(Number(row.day_of_week), row.focus_key as WorkoutFocusKey)
  }
  const sessionByDate = new Map(sessions.map((session) => [session.date, session]))

  const days: WorkoutDayView[] = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index)
    const session = sessionByDate.get(date) ?? null
    const templateFocus = (splitByDay.get(index) ??
      DEFAULT_WORKOUT_SPLIT[index] ??
      "rest") as WorkoutFocusKey

    // Completed/skipped keep the focus they were recorded with.
    if (session && (session.status === "completed" || session.status === "skipped")) {
      return {
        date,
        focus_key: session.focus_key,
        is_rest_day: session.focus_key === "rest",
        session,
        items:
          session.status === "completed"
            ? (itemsBySession.get(session.id) ?? [])
            : [],
      }
    }

    // Planned sessions follow the recurring weekday template.
    if (templateFocus === "rest") {
      return {
        date,
        focus_key: "rest",
        is_rest_day: true,
        session: null,
        items: [],
      }
    }

    const planned =
      session && session.status === "planned"
        ? { ...session, focus_key: templateFocus }
        : null

    return {
      date,
      focus_key: templateFocus,
      is_rest_day: false,
      session: planned,
      items: planned ? (itemsBySession.get(planned.id) ?? []) : [],
    }
  })

  return { weekStart, days, usage }
}

/** Get or create the planned session for a date, following its weekday template. */
export async function ensureWorkoutSession(
  date: ISODate,
): Promise<WorkoutSession> {
  const userId = await getUserId()
  const dayIndex = weekdayIndex(date)
  const focusKey = await workoutTemplateFocus(userId, dayIndex)

  if (focusKey === "rest") {
    throw new Error("Rest day — no workout session needed.")
  }

  const { data: existing, error: existingError } = await supabase
    .from("workout_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("date", date)
    .maybeSingle()

  if (existingError) throw workoutError(existingError, "ensureWorkoutSession")

  if (existing) {
    const session = mapWorkoutSession(existing)
    if (session.status === "completed") return session
    if (session.status === "planned" && session.focus_key === focusKey) {
      return session
    }

    const { data: updated, error: updateError } = await supabase
      .from("workout_sessions")
      .update({
        focus_key: focusKey,
        status: "planned",
        updated_at: new Date().toISOString(),
      })
      .eq("id", session.id)
      .eq("user_id", userId)
      .select("*")
      .single()

    if (updateError) throw workoutError(updateError, "ensureWorkoutSession")
    return mapWorkoutSession(updated)
  }

  const { data: inserted, error: insertError } = await supabase
    .from("workout_sessions")
    .insert({
      user_id: userId,
      date,
      focus_key: focusKey,
      duration_min: 30,
      status: "planned",
    })
    .select("*")
    .single()

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: raced, error: raceError } = await supabase
        .from("workout_sessions")
        .select("*")
        .eq("user_id", userId)
        .eq("date", date)
        .maybeSingle()
      if (raceError) throw workoutError(raceError, "ensureWorkoutSession")
      if (raced) return mapWorkoutSession(raced)
    }
    throw workoutError(insertError, "ensureWorkoutSession")
  }

  return mapWorkoutSession(inserted)
}

async function nextSessionPosition(sessionId: string): Promise<number> {
  const { data, error } = await supabase
    .from("workout_session_items")
    .select("position")
    .eq("session_id", sessionId)
    .order("position", { ascending: false })
    .limit(1)

  if (error) throw workoutError(error, "addSessionExercise")

  return (data && data[0] ? Number(data[0].position) : -1) + 1
}

export async function addSessionExercise(
  sessionId: string,
  exercise: Exercise,
  overrides?: { sets?: number; reps?: string; weight_kg?: number | null },
): Promise<WorkoutItemView> {
  const { data: existing, error: existingError } = await supabase
    .from("workout_session_items")
    .select("*")
    .eq("session_id", sessionId)
    .eq("exercise_id", exercise.id)
    .maybeSingle()

  if (existingError) throw workoutError(existingError, "addSessionExercise")
  if (existing) return mapItemRow(existing, exercise)

  const position = await nextSessionPosition(sessionId)
  const { data, error } = await supabase
    .from("workout_session_items")
    .insert({
      session_id: sessionId,
      exercise_id: exercise.id,
      sets: normalizeSets(overrides?.sets, exercise.default_sets || 3),
      reps: normalizeReps(overrides?.reps, exercise.default_reps || "10"),
      weight_kg: overrides?.weight_kg ?? null,
      is_completed: false,
      position,
    })
    .select("*")
    .single()

  if (error) {
    if (error.code === "23505") {
      const { data: raced } = await supabase
        .from("workout_session_items")
        .select("*")
        .eq("session_id", sessionId)
        .eq("exercise_id", exercise.id)
        .maybeSingle()
      if (raced) return mapItemRow(raced, exercise)
    }
    throw workoutError(error, "addSessionExercise")
  }

  return mapItemRow(data, exercise)
}

/**
 * Replace a planned session's picks with `exercises`, in order. Edits already
 * made to a move that stays in the list are kept; new moves start at defaults.
 */
export async function replaceSessionExercises(
  sessionId: string,
  exercises: Exercise[],
): Promise<WorkoutItemView[]> {
  const { data: existingRows, error: existingError } = await supabase
    .from("workout_session_items")
    .select("*")
    .eq("session_id", sessionId)

  if (existingError) {
    throw workoutError(existingError, "replaceSessionExercises")
  }
  const previousByExercise = new Map<string, any>(
    (existingRows ?? []).map((row: any) => [row.exercise_id, row]),
  )

  const { error: deleteError } = await supabase
    .from("workout_session_items")
    .delete()
    .eq("session_id", sessionId)

  if (deleteError) throw workoutError(deleteError, "replaceSessionExercises")

  const unique: Exercise[] = []
  const seen = new Set<string>()
  for (const exercise of exercises) {
    if (seen.has(exercise.id)) continue
    seen.add(exercise.id)
    unique.push(exercise)
  }
  if (unique.length === 0) return []

  const rows = unique.map((exercise, index) => {
    const previous = previousByExercise.get(exercise.id)
    return {
      session_id: sessionId,
      exercise_id: exercise.id,
      sets: previous ? Number(previous.sets) : normalizeSets(exercise.default_sets),
      reps: previous ? previous.reps : normalizeReps(exercise.default_reps),
      weight_kg: previous ? previous.weight_kg : null,
      is_completed: previous ? Boolean(previous.is_completed) : false,
      position: index,
    }
  })

  const { data, error } = await supabase
    .from("workout_session_items")
    .insert(rows)
    .select("*")

  if (error) throw workoutError(error, "replaceSessionExercises")

  const exerciseById = new Map(unique.map((exercise) => [exercise.id, exercise]))
  return (data ?? [])
    .map((row: any) => mapItemRow(row, exerciseById.get(row.exercise_id) ?? null))
    .sort((a, b) => a.position - b.position)
}

export interface WorkoutItemChanges {
  sets?: number
  reps?: string
  weight_kg?: number | null
  is_completed?: boolean
}

export async function updateSessionItem(
  itemId: string,
  changes: WorkoutItemChanges,
): Promise<void> {
  const patch: Record<string, unknown> = {}

  if (changes.sets !== undefined) patch.sets = normalizeSets(changes.sets)
  if (changes.reps !== undefined) patch.reps = normalizeReps(changes.reps)
  if (changes.weight_kg !== undefined) {
    if (changes.weight_kg == null || !Number.isFinite(changes.weight_kg)) {
      patch.weight_kg = null
    } else {
      patch.weight_kg = Math.round(changes.weight_kg * 100) / 100
    }
  }
  if (changes.is_completed !== undefined) {
    patch.is_completed = changes.is_completed
  }

  if (Object.keys(patch).length === 0) return

  const { error } = await supabase
    .from("workout_session_items")
    .update(patch)
    .eq("id", itemId)

  if (error) throw workoutError(error, "updateSessionItem")
}

export async function removeSessionItem(itemId: string): Promise<void> {
  const { error } = await supabase
    .from("workout_session_items")
    .delete()
    .eq("id", itemId)

  if (error) throw workoutError(error, "removeSessionItem")
}

/** Swap one session item for another menu exercise in the same slot. */
export async function replaceSessionItem(
  itemId: string,
  replacement: Exercise,
): Promise<WorkoutItemView> {
  const { data: existing, error: existingError } = await supabase
    .from("workout_session_items")
    .select("*")
    .eq("id", itemId)
    .maybeSingle()

  if (existingError) throw workoutError(existingError, "replaceSessionItem")
  if (!existing) throw new Error("That move is no longer in this session.")

  const { data: duplicate, error: duplicateError } = await supabase
    .from("workout_session_items")
    .select("id")
    .eq("session_id", existing.session_id)
    .eq("exercise_id", replacement.id)
    .neq("id", itemId)
    .maybeSingle()

  if (duplicateError) throw workoutError(duplicateError, "replaceSessionItem")
  if (duplicate) {
    throw new Error(`${replacement.name} is already in this session.`)
  }

  const { data, error } = await supabase
    .from("workout_session_items")
    .update({
      exercise_id: replacement.id,
      sets: normalizeSets(replacement.default_sets),
      reps: normalizeReps(replacement.default_reps),
      weight_kg: null,
      is_completed: false,
    })
    .eq("id", itemId)
    .select("*")
    .single()

  if (error) throw workoutError(error, "replaceSessionItem")

  return mapItemRow(data, replacement)
}

export async function applyWorkoutAdjustment(
  sessionId: string,
  result: AdjustmentResult,
): Promise<void> {
  if (!result.changed) return

  for (const update of result.updates) {
    await updateSessionItem(update.itemId, { sets: update.sets })
  }

  if (result.removedIds.length > 0) {
    const { error } = await supabase
      .from("workout_session_items")
      .delete()
      .in("id", result.removedIds)

    if (error) throw workoutError(error, "applyWorkoutAdjustment")
  }

  for (const addition of result.added) {
    await addSessionExercise(sessionId, addition.exercise, {
      sets: addition.sets,
      reps: addition.reps,
    })
  }

  const { error } = await supabase
    .from("workout_sessions")
    .update({
      duration_min: Math.max(1, Math.round(result.durationMin)),
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId)

  if (error) throw workoutError(error, "applyWorkoutAdjustment")
}

export interface CompleteWorkoutInput {
  feel: Feel | null
  durationMin: number
  notes?: string | null
}

/**
 * Finish a session: mark it completed, stamp every item done, and bridge it
 * into the `activities` journal as one completed row (create or update).
 */
export async function completeWorkoutSession(
  sessionId: string,
  finish: CompleteWorkoutInput,
): Promise<WorkoutSession> {
  const userId = await getUserId()

  const { data: sessionRow, error: sessionError } = await supabase
    .from("workout_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle()

  if (sessionError) throw workoutError(sessionError, "completeWorkoutSession")
  if (!sessionRow) throw new Error("That session no longer exists.")

  const session = mapWorkoutSession(sessionRow)

  const { data: itemRows, error: itemsError } = await supabase
    .from("workout_session_items")
    .select("*")
    .eq("session_id", session.id)
    .order("position", { ascending: true })

  if (itemsError) throw workoutError(itemsError, "completeWorkoutSession")
  const rows = itemRows ?? []
  if (rows.length === 0) {
    throw new Error("Pick at least one move before you finish.")
  }

  const exerciseIds = [
    ...new Set(rows.map((row: any) => row.exercise_id as string)),
  ]
  const { data: exerciseRows, error: exerciseError } = await supabase
    .from("exercises")
    .select("*")
    .in("id", exerciseIds)

  if (exerciseError) throw workoutError(exerciseError, "completeWorkoutSession")
  const exerciseById = new Map<string, Exercise>()
  for (const row of exerciseRows ?? []) {
    const exercise = mapExercise(row)
    exerciseById.set(exercise.id, exercise)
  }

  const items: WorkoutItemView[] = rows.map((row: any) =>
    mapItemRow(row, exerciseById.get(row.exercise_id) ?? null),
  )

  let focusKey = session.focus_key
  if (session.status !== "completed") {
    const template = await workoutTemplateFocus(
      userId,
      weekdayIndex(session.date),
    )
    if (template === "rest") {
      throw new Error("This day is a rest day now — nothing to log.")
    }
    focusKey = template
  }

  const durationMin = Math.max(
    1,
    Math.round(Number(finish.durationMin) || session.duration_min || 30),
  )
  const notes = finish.notes?.trim() || null
  const draft = buildWorkoutActivityDraft({
    date: session.date,
    focusKey,
    items,
    durationMin,
    feel: finish.feel ?? null,
    notes,
  })

  let activityId = session.activity_id
  if (activityId) {
    try {
      await updateActivity(activityId, draft)
    } catch (err) {
      console.warn("completeWorkoutSession: activity update failed", err)
      activityId = null
    }
  }
  if (!activityId) {
    const activity = await addActivity(draft)
    activityId = activity.id
  }

  const { data: updatedRow, error: updateError } = await supabase
    .from("workout_sessions")
    .update({
      focus_key: focusKey,
      duration_min: durationMin,
      status: "completed",
      feel: finish.feel ?? null,
      notes,
      activity_id: activityId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id)
    .eq("user_id", userId)
    .select("*")
    .single()

  if (updateError) throw workoutError(updateError, "completeWorkoutSession")

  const { error: tickError } = await supabase
    .from("workout_session_items")
    .update({ is_completed: true })
    .eq("session_id", session.id)

  if (tickError) throw workoutError(tickError, "completeWorkoutSession")

  return mapWorkoutSession(updatedRow)
}

export interface ApplyGeneratedWorkoutPlanOptions {
  sessionMinutes: number
  today?: ISODate
}

export interface AppliedWorkoutPlanSummary {
  addedMoves: number
  reusedMoves: number
  scheduledDays: number
  preservedDays: number
}

export async function applyGeneratedWorkoutPlan(
  plan: GeneratedWorkoutPlan,
  options: ApplyGeneratedWorkoutPlanOptions,
): Promise<AppliedWorkoutPlanSummary> {
  if (plan.days.length !== 7) {
    throw new Error("applyGeneratedWorkoutPlan: plan needs 7 days.")
  }
  const userId = await getUserId()
  const today = options.today ?? toISODate(new Date())
  const weekStart = startOfWeek(parseISODate(today))
  const weekEnd = addDays(weekStart, 6)
  const minutes = Math.max(1, Math.round(options.sessionMinutes || 30))
  const now = new Date().toISOString()

  const existing = await getExercises()
  const menuByName = new Map<string, Exercise>()
  for (const exercise of existing) {
    menuByName.set(exercise.name.trim().toLowerCase(), exercise)
  }

  const reusedMoves = plan.menu.filter((exercise) =>
    menuByName.has(exercise.name.trim().toLowerCase()),
  ).length
  const newMoves = plan.menu.filter(
    (exercise) => !menuByName.has(exercise.name.trim().toLowerCase()),
  )
  if (newMoves.length > 0) {
    const { data, error } = await supabase
      .from("exercises")
      .insert(
        newMoves.map((exercise) => ({
          user_id: userId,
          name: exercise.name.trim(),
          category: exercise.category,
          equipment: exercise.equipment,
          default_sets: normalizeSets(exercise.sets),
          default_reps: normalizeReps(exercise.reps),
          notes: exercise.notes?.trim() || null,
        })),
      )
      .select("*")

    if (error) throw workoutError(error, "applyGeneratedWorkoutPlan")

    for (const row of data ?? []) {
      const exercise = mapExercise(row)
      menuByName.set(exercise.name.trim().toLowerCase(), exercise)
    }
  }

  const { error: clearError } = await supabase
    .from("workout_sessions")
    .delete()
    .eq("user_id", userId)
    .eq("status", "planned")
    .gte("date", today)

  if (clearError) throw workoutError(clearError, "applyGeneratedWorkoutPlan")

  const { error: splitError } = await supabase
    .from("workout_split_days")
    .upsert(
      plan.days.map((day, index) => ({
        user_id: userId,
        day_of_week: index,
        focus_key: day.focus_key,
        updated_at: now,
      })),
      { onConflict: "user_id,day_of_week" },
    )

  if (splitError) throw workoutError(splitError, "applyGeneratedWorkoutPlan")

  const { data: keptRows, error: keptError } = await supabase
    .from("workout_sessions")
    .select("date, status")
    .eq("user_id", userId)
    .gte("date", weekStart)
    .lte("date", weekEnd)
    .in("status", ["completed", "skipped"])

  if (keptError) throw workoutError(keptError, "applyGeneratedWorkoutPlan")

  const preservedDates = new Set(
    (keptRows ?? []).map((row: any) => row.date as ISODate),
  )
  const startIndex = weekdayIndex(today)
  let scheduledDays = 0
  let preservedDays = 0

  for (let index = startIndex; index < 7; index++) {
    const day = plan.days[index]
    if (day.focus_key === "rest") continue
    const date = addDays(weekStart, index)
    if (preservedDates.has(date)) {
      preservedDays += 1
      continue
    }
    const picks: Exercise[] = []
    for (const moveName of day.moves) {
      const exercise = menuByName.get(moveName.trim().toLowerCase())
      if (exercise) picks.push(exercise)
    }
    if (picks.length === 0) continue

    const session = await ensureWorkoutSession(date)
    if (session.status === "completed" || session.status === "skipped") {
      preservedDays += 1
      continue
    }

    const { error: durationError } = await supabase
      .from("workout_sessions")
      .update({
        duration_min: minutes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", session.id)
      .eq("user_id", userId)

    if (durationError) throw workoutError(durationError, "applyGeneratedWorkoutPlan")

    await replaceSessionExercises(session.id, picks)
    scheduledDays += 1
  }

  return {
    addedMoves: newMoves.length,
    reusedMoves,
    scheduledDays,
    preservedDays,
  }
}
