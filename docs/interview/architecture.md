# MealKit — architecture and data flow

> Open this file during the demo if you want the diagram on screen.
> Mermaid renders on GitHub, in Obsidian, and in VS Code with a Mermaid preview extension.
> If your viewer does not render Mermaid, use the ASCII version below.

---

## Compact diagram (slide version)

```mermaid
flowchart LR
  subgraph Client["React 19 SPA — Vite + Tailwind"]
    UI["Pages"]
    Auth["AuthContext"]
    Log["MealLogContext"]
    Data["lib/db.ts"]
    AI["lib/gemini.ts"]
  end
  SA["Supabase Auth"]
  PG[("Postgres + RLS")]
  GM["Gemini API"]
  LS[("localStorage fallback")]

  UI --> Auth --> SA
  UI --> Data --> PG
  UI --> AI --> GM
  UI --> Log
  Log --> Data
  Log -. signed-out .-> LS
```

---

## Detailed diagram

```mermaid
flowchart TB
  subgraph Browser["Browser — React 19 SPA"]
    UI["Pages and components"]
    AuthC["AuthContext<br/>session, openAuth"]
    LogC["MealLogContext<br/>pendingMigrations, syncError"]
    DB["lib/db.ts<br/>user-scoped queries"]
    AI["lib/gemini.ts<br/>REST generateContent"]
    Demo["lib/demo.ts<br/>signed-out sample data"]
    LS[("localStorage<br/>fallback cache")]
  end

  subgraph Supabase["Supabase"]
    SA["Auth<br/>email + Google OAuth"]
    PG[("Postgres<br/>RLS on every user table")]
  end

  GM["Google Gemini API"]
  V["Vercel<br/>static hosting + SPA rewrite"]

  V -. serves .-> Browser
  UI --> AuthC --> SA
  UI --> DB --> PG
  UI --> AI --> GM
  UI --> LogC
  LogC --> DB
  LogC --> LS
  UI --> Demo
```

---

## ASCII fallback

```text
┌──────────────────────────── Browser (React 19 SPA) ────────────────────────────┐
│                                                                                 │
│  Pages ──► AuthContext ──► Supabase Auth                                        │
│    │                                                                            │
│    ├──► lib/db.ts ─────────► Supabase Postgres (RLS on every user table)        │
│    │                                                                            │
│    ├──► lib/gemini.ts ─────► Google Gemini API                                  │
│    │                                                                            │
│    └──► MealLogContext ────► lib/db.ts                                          │
│                  └─────────► localStorage (signed-out fallback)                 │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
                                   ▲
                                   │ serves static build
                                Vercel
                          (SPA rewrite to index.html)
```

---

## Components

| Piece | Where | Responsibility |
|---|---|---|
| Routing and pages | `src/App.tsx`, `src/pages/` | Home, Plan, Kitchen (meals/inventory/grocery), Activity, Progress, Profile |
| Auth | `src/context/AuthContext.tsx` | Supabase session, sign-in/out, auth modal |
| Data layer | `src/lib/db.ts` | Every read and write; all queries filtered by the session `user_id` |
| AI helper | `src/lib/gemini.ts` | Ingredient ideas, nutrition estimate, photo estimate, weekly analysis, chat |
| Meal log | `src/context/MealLogContext.tsx` | Single source of truth; cloud sync; local fallback; migration and sync errors |
| Demo data | `src/lib/demo.ts` | Sample data for signed-out visitors; no database access |
| Database | Supabase Postgres | Tables, constraints, indexes, RLS policies |
| Auth service | Supabase Auth | Email/password and Google OAuth; session tokens |
| AI service | Google Gemini | Text and image understanding over HTTPS |
| Hosting | Vercel | Static build; rewrites every route to `index.html` |

---

## Data flows

### 1. Auth and scoping

1. `AuthContext` receives the Supabase session.
2. `getUserId()` in `src/lib/supabase.ts` caches the signed-in user id.
3. Every query in `db.ts` includes that id; RLS also enforces ownership in Postgres.
4. Signed-out users see demo data from `demo.ts`, not real tables.

### 2. Kitchen loop

1. `meals` + `meal_ingredients` define the meal library.
2. `meal_plan` stores one slot per user, date, and meal type; unique constraint prevents duplicates.
3. `grocery_list` is generated from the plan, with inventory used to skip or pre-check items.
4. Inventory is household-scoped: members of the same household see the same pantry.

### 3. Health loop

1. `user_profiles` holds age, sex, height, weight, goal, activity level, BMR/TDEE, and macro targets.
2. `meal_log` stores one row per food; `MealLogContext` keeps the UI in sync and exposes sync errors.
3. `activities` store planned and completed sessions; burn is estimated with MET × weight × hours.
4. `weight_logs` and `weekly_checkins` feed the progress screen; a check-in persists the AI report.

### 4. AI assist

1. The page calls `src/lib/gemini.ts` with a prompt and optional image.
2. Gemini returns text; `extractJSON` parses the structured result.
3. The UI shows the estimate, confidence, portion assumption, and reasoning.
4. The user confirms or corrects before anything is saved.

### 5. Degraded modes

- No AI key or quota failure: nutrition falls back to Mifflin-St Jeor/TDEE; burn falls back to MET.
- Signed out: demo data everywhere; meal log uses `localStorage`.
- Missing meal-log migrations: `MealLogBanner` explains the problem instead of dropping data.

---

## Trust boundaries and known gaps

- The browser holds the Supabase anon key and the Gemini key. The anon key is safe only because RLS is enforced; the Gemini key is exposed in the bundle and should move behind a server-side proxy.
- `src/lib/db.ts` has a stale comment about the service-role key. The implementation uses the anon key; fix the comment when touching the file.
- `localStorage` may hold health-profile data and meal-log fallback in plaintext; clear it on sign-out and avoid caching more than necessary.
- The social feed is disabled with `FEATURES.communityFeed` and `FEATURES.communitySharing`; friends and household plumbing remain because the pantry invite flow depends on them.

---

## What the diagram deliberately leaves out

- Community feed and group plans (feature-flagged; not part of the two-pillar demo).
- Google Calendar hooks in the schema (not used in the current UI).
- Notifications polling every 30 seconds (supporting detail, not core architecture).
