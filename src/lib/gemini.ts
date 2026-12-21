// Gemini helpers for the add-meal form.
// Uses the generateContent REST endpoint directly (no SDK dependency).
// Requires VITE_GEMINI_API_KEY in .env.

import { ACTIVITY_LABELS, GOAL_LABELS, type FormulaResult } from "./nutrition"
import type {
  ActivityLevel,
  Goal,
  ISODate,
  ScannedInventoryItem,
  Sex,
  WeeklyProgressReport,
  WeightLogEntry,
} from "./types"
import type { HealthAvoidItem } from "./healthProfile"
import {
  buildWorkoutPlanPrompt,
  validateGeneratedWorkoutPlan,
  type GeneratedWorkoutPlan,
  type WorkoutAiAnswers,
} from "./workoutAi"

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY as string | undefined
const DEFAULT_MODEL =
  import.meta.env.VITE_GEMINI_MODEL as string | undefined ?? "gemini-3.6-flash"
const STORAGE_KEY = "meal-kit-gemini-model"

export interface GeminiModelOption {
  id: string
  label: string
}

export const AVAILABLE_MODELS: GeminiModelOption[] = [
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite" },
]

export function getSelectedModel(): string {
  if (typeof window === "undefined") return DEFAULT_MODEL
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved && AVAILABLE_MODELS.some((m) => m.id === saved)) return saved
  return DEFAULT_MODEL
}

export function setSelectedModel(id: string): void {
  window.localStorage.setItem(STORAGE_KEY, id)
}

const ENDPOINT = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[]
}

function extractJSON<T>(text: string): T {
  const trimmed = text.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
  return JSON.parse((fenced ? fenced[1] : trimmed).trim()) as T
}

class GeminiError extends Error {
  retryable: boolean

  constructor(message: string, retryable: boolean) {
    super(message)
    this.retryable = retryable
  }
}

interface GeminiPart {
  text?: string
  inline_data?: {
    mime_type: string
    data: string
  }
}

async function requestParts<T>(model: string, parts: GeminiPart[]): Promise<T> {
  if (!GEMINI_API_KEY) {
    throw new Error("Gemini API key missing. Add VITE_GEMINI_API_KEY to .env")
  }
  const res = await fetch(
    `${ENDPOINT(model)}?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    },
  )
  if (!res.ok) {
    const message = `Gemini request failed (${res.status}): ${await res.text()}`
    throw new GeminiError(message, res.status === 429 || res.status >= 500)
  }
  const data = (await res.json()) as GeminiResponse
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? ""
  if (!text) throw new Error("Gemini returned an empty response")
  return extractJSON<T>(text)
}

async function callGeminiParts<T>(parts: GeminiPart[]): Promise<T> {
  if (!GEMINI_API_KEY) {
    throw new Error("Gemini API key missing. Add VITE_GEMINI_API_KEY to .env")
  }
  const selected = getSelectedModel()
  const attempts = [
    selected,
    ...AVAILABLE_MODELS.map((m) => m.id).filter((id) => id !== selected),
  ]
  let lastError: unknown
  for (const model of attempts) {
    try {
      return await requestParts<T>(model, parts)
    } catch (err) {
      lastError = err
      if (err instanceof GeminiError && !err.retryable) throw err
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini models failed.")
}

export function callGeminiJSON<T>(prompt: string): Promise<T> {
  return callGeminiParts<T>([{ text: prompt }])
}

export async function generateWorkoutPlan(
  answers: WorkoutAiAnswers,
): Promise<GeneratedWorkoutPlan> {
  const raw = await callGeminiJSON<unknown>(buildWorkoutPlanPrompt(answers))
  const first = validateGeneratedWorkoutPlan(raw, answers)
  if (first.plan) return first.plan

  console.warn("generateWorkoutPlan: retrying after", first.issues)
  const retryRaw = await callGeminiJSON<unknown>(
    buildWorkoutPlanPrompt(answers, first.issues),
  )
  const second = validateGeneratedWorkoutPlan(retryRaw, answers)
  if (second.plan) return second.plan

  console.warn("generateWorkoutPlan: invalid response", second.issues)
  throw new Error("The AI plan came back incomplete. Please try again.")
}

export async function suggestIngredients(mealName: string): Promise<string[]> {
  const prompt = `
You are a recipe assistant. Based on the meal name, list the typical ingredients needed.

Meal name: ${mealName}

Return a JSON array of ingredient names only (no quantities, no units). Keep it concise (5 to 12 common ingredients). Use plain names like "chicken", "garlic", "salt".
`.trim()
  const result = await callGeminiJSON<unknown>(prompt)
  if (!Array.isArray(result)) return []
  return result
    .filter((s): s is string => typeof s === "string")
    .map((s) => s.trim())
    .filter(Boolean)
}

export interface NutritionInfo {
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  sugar_g: number
}

export interface NutritionRecommendation {
  daily_calorie_target: number
  protein_g_target: number
  carbs_g_target: number
  fat_g_target: number
  reasoning: string
}

export interface NutritionRecommendationInput {
  age: number
  sex: Sex
  height_cm: number
  weight_kg: number
  goal: Goal
  activity_level: ActivityLevel
  formula: FormulaResult
}

export async function recommendNutrition(
  input: NutritionRecommendationInput,
): Promise<NutritionRecommendation> {
  const formula = input.formula
  const prompt = `
You are a certified nutrition coach. Based on the profile and a baseline computed with the Mifflin-St Jeor equation, recommend a sensible daily calorie and macro target.

Profile:
- Age: ${input.age}
- Sex: ${input.sex}
- Height: ${input.height_cm} cm
- Weight: ${input.weight_kg} kg
- Goal: ${input.goal} (${GOAL_LABELS[input.goal]})
- Activity: ${input.activity_level} (${ACTIVITY_LABELS[input.activity_level]})

Baseline:
- BMR: ${formula.bmr_kcal} kcal
- TDEE: ${formula.tdee_kcal} kcal
- Formula daily target: ${formula.daily_calorie_target} kcal

Return a JSON object with exactly these keys:
{"daily_calorie_target": <integer, within 10% of the formula target>, "protein_g_target": <integer grams>, "carbs_g_target": <integer grams>, "fat_g_target": <integer grams>, "reasoning": "<one or two sentences>"}
`.trim()
  const result = await callGeminiJSON<Partial<NutritionRecommendation>>(prompt)

  const aiTarget = Math.round(Number(result.daily_calorie_target) || 0)
  const target = aiTarget
    ? Math.max(
        Math.round(formula.daily_calorie_target * 0.9),
        Math.min(Math.round(formula.daily_calorie_target * 1.1), aiTarget),
      )
    : formula.daily_calorie_target

  const pick = (n: unknown, fallback: number) => {
    const v = Number(n)
    return v > 0 ? Math.round(v) : fallback
  }

  return {
    daily_calorie_target: target,
    protein_g_target: pick(result.protein_g_target, formula.protein_g_target),
    carbs_g_target: pick(result.carbs_g_target, formula.carbs_g_target),
    fat_g_target: pick(result.fat_g_target, formula.fat_g_target),
    reasoning:
      typeof result.reasoning === "string" ? result.reasoning.trim() : "",
  }
}

export async function estimateNutrition(
  mealName: string,
  ingredients: string[],
): Promise<NutritionInfo> {
  const prompt = `
You are a nutrition assistant. Estimate the nutritional values for this meal, per single serving.

Meal name: ${mealName}
Ingredients: ${ingredients.join(", ") || "(none provided)"}

Return a JSON object with only these numeric keys:
{"calories": <number in kcal>, "protein_g": <number>, "carbs_g": <number>, "fat_g": <number>, "sugar_g": <number>}
`.trim()
  const result = await callGeminiJSON<Partial<NutritionInfo>>(prompt)
  return {
    calories: Math.max(0, Math.round(Number(result.calories) || 0)),
    protein_g: Math.max(0, Number(result.protein_g) || 0),
    carbs_g: Math.max(0, Number(result.carbs_g) || 0),
    fat_g: Math.max(0, Number(result.fat_g) || 0),
    sugar_g: Math.max(0, Number(result.sugar_g) || 0),
  }
}

async function downscaleImage(
  dataUrl: string,
  maxSize = 1024,
  quality = 0.85,
): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("Could not read the image"))
    img.src = dataUrl
  })
  const scale = Math.min(1, maxSize / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Could not process the image")
  ctx.drawImage(image, 0, 0, width, height)
  return canvas.toDataURL("image/jpeg", quality)
}

/** One food the AI recognised in the photo, with the reasoning behind it. */
export interface MealItemFlag {
  /** "danger" = squarely an avoid-list item; "warning" = overlap or limit. */
  level: "warning" | "danger"
  /** Short, metric-based why, e.g. "high sugar — visceral fat". */
  reason: string
}

export interface MealEstimateItem {
  /** Short dish name, e.g. "Nasi lemak". */
  name: string
  /** The portion the estimate is based on, e.g. "1 packet (~250 g)". */
  portion: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  sugar_g: number
  /** What the AI sees, the portion it assumed, and how it got the number. */
  justification: string
  confidence: "low" | "medium" | "high"
  /** Set when the food clashes with the user's saved avoid list. */
  flag?: MealItemFlag | null
}

export interface MealEstimate {
  /** One sentence about the meal as a whole. */
  summary: string
  items: MealEstimateItem[]
}

export interface MealPhotoInput {
  description: string
  imageDataUrl?: string
  /** The user says the AI got the food wrong, e.g. "no this is nasi ayam". */
  correction?: string
  /** Saved from the check-up analysis — foods to steer away from. */
  avoidList?: HealthAvoidItem[]
}

const MEAL_PROMPT = `You are a nutrition assistant who knows Malaysian and Singaporean food: hawker centres, kopitiams, mamaks, and home cooking.

Identify every food and drink in the photo (or from the description) and estimate the nutrition for one serving of each, the way it is normally served here.

Portion guide:
- A nasi lemak, nasi ayam, or nasi kandar packet is one packet (~200-300 g with rice).
- Bihun goreng, mee goreng, char kway teow, and fried bee hoon are one plate (~400-600 g).
- Roti canai and roti tisu are one piece.
- A teh tarik is one cup (~250 ml, sweet, about 90 kcal). Teh o and kopi o kosong are about 30-50 kcal a cup.
- Sayur, sambal, and a boiled egg are part of the dish unless the photo clearly separates them.

Rules:
- One item per distinct food or drink. A nasi lemak with anchovies and egg is ONE item, not three.
- If the description names the food, trust it over the photo.
- Calories are for the whole portion shown, not per 100 g.
- Be honest about uncertainty: use "low" confidence for anything you cannot clearly see.

Return a JSON object:
{"summary": "<one sentence about the meal>", "items": [{"name": "<short dish name>", "portion": "<portion you assumed>", "calories": <number>, "protein_g": <number>, "carbs_g": <number>, "fat_g": <number>, "sugar_g": <number>, "justification": "<1-2 plain sentences: what you see, the portion you assumed, and how you got the number>", "confidence": "low" | "medium" | "high", "flag": null | {"level": "warning" | "danger", "reason": "<short why>"}}]}`

function buildMealPrompt(input: {
  description: string
  photoAttached: boolean
  correction: string
  avoidList?: HealthAvoidItem[]
}): string {
  const sections = [MEAL_PROMPT]
  if (input.description) {
    sections.push(`The user says this is: ${input.description}`)
  } else if (input.photoAttached) {
    sections.push("No description was given, so read the photo.")
  } else {
    sections.push("No description and no photo were given.")
  }
  if (input.correction) {
    sections.push(
      `The user says a previous identification was wrong. Their correction: "${input.correction}". The correction overrides the description and the photo, so treat it as the truth about what the food is and estimate again.`,
    )
  }
  if (input.avoidList?.length) {
    const lines = input.avoidList
      .map(
        (item) =>
          `- ${item.food} — ${item.severity.toUpperCase()}${
            item.reason ? ` (because of ${item.reason})` : ""
          }`,
      )
      .join("\n")
    sections.push(`The user's saved check-up analysis asks them to steer away from:
${lines}
Check every item you identify against that list. Set "flag" to {"level": "danger", "reason": "<short why>"} when the food is squarely one of these, {"level": "warning", "reason": "<short why>"} when it overlaps with a limit item or is a close relative of one (same sauce, same base, same cooking style), and null otherwise. Anchor every reason in the saved metric it stresses — e.g. "high sugar — limiting sugary drinks for visceral fat" — without diagnosing or claiming any food treats a condition. Do not put the warning inside the item name; the app renders the flag itself.`)
  }
  return sections.join("\n\n")
}

function asText(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function asConfidence(value: unknown): MealEstimateItem["confidence"] {
  const text = asText(value).toLowerCase()
  return text === "low" || text === "high" ? text : "medium"
}

/** Narrows whatever the model returned into a flag, or null. */
function asFlag(value: unknown): MealItemFlag | null {
  if (typeof value !== "object" || value === null) return null
  const raw = value as { level?: unknown; reason?: unknown }
  const reason = asText(raw.reason)
  if (!reason) return null
  const level = asText(raw.level).toLowerCase()
  return { level: level === "danger" ? "danger" : "warning", reason }
}

/** Narrows whatever the check-up returned into a clean avoid list. */
function parseAvoidList(raw: unknown): HealthAvoidItem[] {
  if (!Array.isArray(raw)) return []
  const out: HealthAvoidItem[] = []
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue
    const item = entry as {
      food?: unknown
      reason?: unknown
      severity?: unknown
    }
    const food = asText(item.food)
    if (!food) continue
    out.push({
      food,
      reason: asText(item.reason),
      severity:
        asText(item.severity).toLowerCase() === "avoid" ? "avoid" : "limit",
    })
  }
  return out
}

interface RawEstimateItem {
  name?: unknown
  portion?: unknown
  calories?: unknown
  protein_g?: unknown
  carbs_g?: unknown
  fat_g?: unknown
  sugar_g?: unknown
  justification?: unknown
  confidence?: unknown
  flag?: unknown
}

function parseEstimateItem(
  raw: RawEstimateItem,
  fallbackName: string,
): MealEstimateItem {
  const name = asText(raw.name, fallbackName) || fallbackName
  const calories = Math.round(asNumber(raw.calories))
  return {
    name,
    portion: asText(raw.portion),
    calories,
    protein_g: asNumber(raw.protein_g),
    carbs_g: asNumber(raw.carbs_g),
    fat_g: asNumber(raw.fat_g),
    sugar_g: asNumber(raw.sugar_g),
    justification:
      asText(raw.justification) ||
      `Estimated about ${calories} kcal for one ${name.toLowerCase()}.`,
    confidence: asConfidence(raw.confidence),
    flag: asFlag(raw.flag),
  }
}

interface RawEstimate {
  summary?: unknown
  items?: unknown
}

/**
 * Turns whatever the model returned into a list of foods. The model usually
 * answers with `items`, but a flat answer is accepted too so a single dish
 * still comes through.
 */
export function parseMealEstimate(
  raw: unknown,
  fallbackName = "Logged meal",
): MealEstimate {
  const source = (raw ?? {}) as RawEstimate
  const rawItems = Array.isArray(source.items) ? source.items : []
  const items = rawItems
    .filter(
      (entry): entry is RawEstimateItem =>
        typeof entry === "object" && entry !== null,
    )
    .map((entry) => parseEstimateItem(entry, fallbackName))
  if (items.length) {
    return { summary: asText(source.summary), items }
  }
  const flat = parseEstimateItem(source as RawEstimateItem, fallbackName)
  if (flat.calories > 0)
    return { summary: asText(source.summary), items: [flat] }
  return { summary: asText(source.summary), items: [] }
}

export async function estimateMealFromPhoto(
  input: MealPhotoInput,
): Promise<MealEstimate> {
  const parts: GeminiPart[] = []
  let photoAttached = false
  if (input.imageDataUrl) {
    try {
      const prepared = await downscaleImage(input.imageDataUrl)
      const [meta, data] = prepared.split(",")
      const mime = meta.match(/data:([^;]+);base64/)?.[1] ?? "image/jpeg"
      parts.push({ inline_data: { mime_type: mime, data } })
      photoAttached = true
    } catch {
      // Fall back to a text-only estimate if the image can't be processed.
    }
  }
  const correction = input.correction?.trim() ?? ""
  parts.push({
    text: buildMealPrompt({
      description: input.description.trim(),
      photoAttached,
      correction,
      avoidList: input.avoidList,
    }),
  })
  const raw = await callGeminiParts<unknown>(parts)
  return parseMealEstimate(raw, input.description.trim() || "Logged meal")
}

export interface HealthSummaryResult {
  summary: string
  avoid_list?: HealthAvoidItem[]
}

/**
 * Turns a check-up photo (or the user's own typed notes) into a short,
 * plain-language focus summary plus an avoid list. The image is not stored.
 */
export async function summarizeHealthProfile(input: {
  imageDataUrl?: string
  text?: string
}): Promise<HealthSummaryResult> {
  const parts: GeminiPart[] = []
  if (input.imageDataUrl) {
    const prepared = await downscaleImage(input.imageDataUrl, 1600, 0.86)
    const [meta, data] = prepared.split(",")
    const mime = meta.match(/data:([^;]+);base64/)?.[1] ?? "image/jpeg"
    parts.push({ inline_data: { mime_type: mime, data } })
  }
  const sourceNote = input.imageDataUrl
    ? "Read the health screening sheet in the photo carefully."
    : `The user typed these notes about what they want to focus on: ${
        input.text?.trim() || ""
      }`
  const prompt = `You are turning a health check-up into a short, plain-language focus summary the user can edit.
${sourceNote}
Do not diagnose or invent missing values. Frame everything as general lifestyle guidance, never as medical treatment.
Give a balanced summary: first note the results that are already good or in a healthy range (for example good bone density, high muscle mass, normal blood pressure), then highlight the areas the user most needs to focus on, with the reason. Use a warm, encouraging tone (for example: "Your bone density and muscle mass look good, so keep that up. Body fat is high, though, so focus on lowering it — less sugar and fried food, more protein and fibre."). Keep the summary to 2-4 sentences and only mention what is actually shown on the sheet.
Also derive a short "avoid_list" of local Malaysian/Singaporean food and drink categories the user should steer away from, based only on findings that are clearly elevated or outside range. Severity "avoid" for the worst clashes, "limit" for things to keep small and rare. Keep the list to 3-6 items with no repeats. Mention uncertainty if handwriting is unclear.
Return JSON only with this shape:
{"summary":"<free-text summary>","avoid_list":[{"food":"shared food type","reason":"<short why, tied to the finding>","severity":"avoid|limit"}]}`
  parts.push({ text: prompt })
  const draft = await callGeminiParts<Partial<HealthSummaryResult>>(parts)
  return {
    summary: asText(draft.summary),
    avoid_list: parseAvoidList((draft as { avoid_list?: unknown }).avoid_list),
  }
}

export interface WeeklyProgressInput {
  weekStart: ISODate
  weekEnd: ISODate
  /** Chronological weigh-ins for context. */
  weighIns: WeightLogEntry[]
  /** Change since the last weigh-in before the week, in kg (null = unknown). */
  weightDeltaKg: number | null
  /** Latest recorded weight, in kg (null = no weigh-ins yet). */
  latestWeightKg: number | null
  /** Calories/macros for each day of the week logged so far. */
  perDay: Array<{
    date: ISODate
    calories: number
    protein_g: number
    carbs_g: number
    fat_g: number
    logged: boolean
  }>
  dailyCalorieTarget: number | null
  proteinTarget: number | null
  carbsTarget: number | null
  fatTarget: number | null
  activityMin: number
  burnLow: number
  burnHigh: number
  goal: Goal
  /** Pre-built plain-language health context (from summarizeHealthForPrompt). */
  healthSummary: string
}

function normalizeWeeklyReport(
  raw: Partial<WeeklyProgressReport>,
): WeeklyProgressReport {
  const rating = Math.max(1, Math.min(5, Math.round(Number(raw.rating) || 3)))
  return {
    rating,
    rating_label:
      typeof raw.rating_label === "string" ? raw.rating_label : "",
    headline:
      typeof raw.headline === "string"
        ? raw.headline
        : "Here's how your week went.",
    weight_note:
      typeof raw.weight_note === "string" ? raw.weight_note : "",
    highlights: Array.isArray(raw.highlights)
      ? raw.highlights
          .filter((v): v is string => typeof v === "string")
          .slice(0, 5)
      : [],
    next_steps: Array.isArray(raw.next_steps)
      ? raw.next_steps
          .filter((v): v is string => typeof v === "string")
          .slice(0, 4)
      : [],
  }
}

/**
 * Writes a warm, non-jargony weekly check-in from the week's data. Returns a
 * structured report including an AI progress score (1–5) that is saved with
 * the check-in so the user can watch it trend over time.
 */
export async function analyzeWeeklyProgress(
  input: WeeklyProgressInput,
): Promise<WeeklyProgressReport> {
  const weighLines = input.weighIns.length
    ? input.weighIns.map((w) => `${w.date} — ${w.weight_kg} kg`).join("\n")
    : "(no weigh-ins logged yet)"
  const deltaText =
    input.weightDeltaKg == null
      ? "not enough weigh-ins to tell yet"
      : input.weightDeltaKg === 0
        ? "no change"
        : `${input.weightDeltaKg > 0 ? "+" : ""}${input.weightDeltaKg.toFixed(1)} kg`
  const latestText =
    input.latestWeightKg == null
      ? "(no weigh-ins logged yet)"
      : `${input.latestWeightKg} kg`
  const dayLines = input.perDay
    .map((d) => {
      const kcal = d.logged ? `${d.calories}` : "not logged"
      const target = input.dailyCalorieTarget
        ? ` / ${input.dailyCalorieTarget} kcal`
        : ""
      return `${d.date} — ${kcal}${target}`
    })
    .join("\n")

  const prompt = `You are a warm, supportive personal trainer and nutrition coach writing this week's progress check-in in plain, encouraging language. No jargon, no medical claims.

Week: ${input.weekStart} to ${input.weekEnd}

Body & health:
- Goal: ${input.goal} (${GOAL_LABELS[input.goal]})
- Latest weight: ${latestText}
- Weight change since before this week: ${deltaText}
- Recent weigh-ins:\n${weighLines}
- Health focus from their check-up summary:\n${input.healthSummary || "(none saved)"}

Food this week (logged):
${dayLines}
- Protein target: ${input.proteinTarget ?? "not set"} g/day
- Carbs target: ${input.carbsTarget ?? "not set"} g/day
- Fat target: ${input.fatTarget ?? "not set"} g/day

Activity this week:
- Completed: ${input.activityMin} min
- Estimated calories burned: ${input.burnLow}–${input.burnHigh} kcal

Write a motivational but detailed check-in. Rules:
- Lead with the person, not the numbers. Celebrate consistency and effort.
- If weight went down, say so plainly (e.g. "you're down 0.5 kg"). If it stayed flat, give a healthy reason when the data supports it (protein + training building muscle, water, etc.) instead of discouraging them.
- Tie observations to their goal and health focus. If their health summary mentions body fat or visceral fat, comment on the direction things are heading "at this rate" — without diagnosing or promising a medical result.
- Point out one thing that's working AND one gentle thing to focus on next week.
- No jargon: avoid "BMR", "TDEE", "macros" unless you explain them in plain words. Round numbers simply.

Return JSON only with this shape:
{"rating": <integer 1-5, an overall progress score>, "rating_label": "<short reason for the score, e.g. 'Strong week — consistent deficit'>", "headline": "<one motivational line>", "weight_note": "<1 sentence about weight>", "highlights": ["<plain observation>", ... 2-4 items], "next_steps": ["<practical, jargon-free action>", ... 2-3 items]}`
  const raw = await callGeminiJSON<Partial<WeeklyProgressReport>>(prompt)
  return normalizeWeeklyReport(raw)
}

const PANTRY_PROMPT = `You are a pantry assistant that reads photos of groceries and pantry items, familiar with Malaysian and Singaporean households.

Identify every distinct food or grocery item you can see. Deduplicate: list each item ONCE. If the photo shows several units of the same item (e.g. two cartons of the same milk, a whole tray of eggs), merge them into one entry with a larger quantity.

Return a JSON array, one object per item:
[{"name": "<short plain name, e.g. 'Jasmine rice'>", "quantity": <number>, "unit": "<one of: kg, g, L, ml, piece, pack, bottle, can, jar, carton, box, bag>"}]

Rules:
- quantity is a number, always positive. Use 1 when you cannot tell the amount — it is a best guess.
- Pick a sensible unit; if the size is unclear, use "piece" or "pack".
- Keep names plain and short. Include a brand only when it is clearly visible and helpful.
- Ignore non-food clutter (hands, table, shadows, background).
- If nothing edible is clearly visible, return an empty array [].`

/**
 * Reads a photo of groceries/pantry and returns the items the AI identified,
 * with best-guess quantities. The caller decides how to merge them into
 * inventory — nothing is written here.
 */
export async function scanInventoryPhoto(
  imageDataUrl: string,
): Promise<ScannedInventoryItem[]> {
  const parts: GeminiPart[] = []
  const prepared = await downscaleImage(imageDataUrl, 1600, 0.86)
  const [meta, data] = prepared.split(",")
  const mime = meta.match(/data:([^;]+);base64/)?.[1] ?? "image/jpeg"
  parts.push({ inline_data: { mime_type: mime, data } })
  parts.push({ text: PANTRY_PROMPT })

  const raw = await callGeminiParts<unknown>(parts)
  if (!Array.isArray(raw)) return []

  const out: ScannedInventoryItem[] = []
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue
    const item = entry as { name?: unknown; quantity?: unknown; unit?: unknown }
    const name = asText(item.name)
    if (!name) continue
    const q = Number(item.quantity)
    out.push({
      name,
      quantity: Number.isFinite(q) && q > 0 ? q : null,
      unit: asText(item.unit) || null,
    })
  }
  return out
}
