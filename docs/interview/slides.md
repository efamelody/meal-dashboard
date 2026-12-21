# MealKit — interview deck

> Content source for slides. Reorganize into Google Slides, PowerPoint, or Marp later.
> Keep each slide to 3–5 bullets. Speaker notes are in blockquotes.

---

## Slide 1 — Title

# MealKit

### What's in the kitchen, what's in the body.

A household meal planner and fitness tracker I actually use.

[Your name] · [Role] · [Date]

> Speaker notes: One sentence: "MealKit connects the pantry to the plate, and the plate to your progress."

---

## Slide 2 — Why I built it

- Every meal app wants a subscription. I wanted one I own.
- Runs free on my own Supabase project and Gemini key.
- Built around Malaysian food and a real family pantry.
- I am the user, so every feature has to earn its place.

> Speaker notes: "This is not a portfolio demo. My family uses the pantry list. That constraint is why the app is small."

---

## Slide 3 — Two halves, one loop

```text
KITCHEN — what you have              BODY — what you eat and do
┌──────────────────────┐             ┌──────────────────────┐
│ Meals library        │             │ Goals and targets    │
│ Shared pantry        │◄── PLAN ───►│ Meal log (AI-assisted)│
│ Grocery list         │             │ Activity + weight    │
└──────────────────────┘             └──────────────────────┘
           └──────── weekly check-in ────────┘
```

- **Kitchen:** meals, pantry, weekly plan, grocery list.
- **Body:** targets, meal log, activity, weight, weekly check-in.
- **The bridge:** plan meals → buy groceries; planned meals → logged intake; activity + weight → progress.

> Speaker notes: "Inventory answers 'what can I cook?'. The plan answers 'what will I eat?'. The log answers 'how did it go?'. One loop."

---

## Slide 4 — Architecture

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

- One React SPA, one Postgres database, no microservices.
- Supabase Auth + RLS is the security boundary; the client only holds the anon key.
- AI is optional: user confirms before saving; deterministic formulas keep the app usable when AI fails.

> Speaker notes: "The architecture is deliberately boring. The interesting part is the data model and the fallbacks."
>
> If your slide tool does not render Mermaid, paste the exported SVG or use the ASCII version in `architecture.md`.

---

## Slide 5 — The loop in practice

- **Pantry → Plan → Grocery → Pantry.** Inventory tells you what you can cook; the plan tells you what to buy.
- **Plan → Log → Targets.** Planned meals become logged intake; totals are compared with your daily target.
- **Activity + weight → Weekly check-in → next week.** The check-in turns the week into a rating and next steps.
- Each step is one screen. No separate admin app, no second source of truth.

> Speaker notes: "The grocery list is derived, not typed. That is the difference between a notebook and a system."

---

## Slide 6 — Demo

- **Kitchen:** Home → Kitchen → Plan → Grocery.
- **Health:** Profile → Home meal log → Activity → Progress.
- Six minutes, two pillars, one architecture slide ready in a second window.
- If a section is empty, I add one item live — that is the real workflow anyway.

> Speaker notes: Follow `demo-script.md`. Do not open Community or Plans; the social feed is flag-disabled.

---

## Slide 7 — Deliberately simple

- One SPA and one database; every query goes through `src/lib/db.ts`, scoped by `user_id`.
- RLS on every user table is the real access control; client filters are convenience.
- AI proposes, the user confirms. Deterministic fallbacks: Mifflin-St Jeor for targets, MET for burn.
- Feature flags hide the unfinished social feed instead of deleting code.
- The household shares the pantry; plan, grocery, and logs stay personal for now.

> Speaker notes: "I cut features on purpose. A smaller app that my family uses beats a bigger app that only demos well."

---

## Slide 8 — Next and close

- Household-shared grocery list and meal plan.
- Server-side Gemini proxy with per-user quotas.
- RLS regression tests with two accounts.
- Privacy notice and account deletion for PDPA readiness.

**Two halves, one loop. Small on purpose, because I use it every day.**

> Speaker notes: End on the constraint, not the feature list. Invite questions.

---

## Backup — only if asked

### Data model

- `meal_plan` is keyed by real date + meal type, unique per user; `meal_plan_user_date_idx` keeps week reads fast.
- `grocery_list` is scoped by `week_start` and records `source` (`plan` or `manual`).
- `meal_log` stores one row per food, with AI confidence, reasoning, and user correction.
- Later tables: `health_profiles`, `meal_log_flags`, `households`, `weight_logs`, `weekly_checkins`.

### Security one-liners

- RLS policies exist on every user table; migration 003 restored three that were missing on the live database.
- No raw SQL in the client, no `innerHTML`, no `eval`.
- Known gap: `VITE_GEMINI_API_KEY` is in the client bundle; the fix is a server-side proxy.
- `src/lib/db.ts` has a stale service-role comment; the code actually uses the anon key and RLS.

### If the Home Community card comes up

> "The feed is flag-disabled on purpose. The two pillars are the product. Friends and household plumbing stay because family sharing needs it."
