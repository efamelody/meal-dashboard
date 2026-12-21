# MealKit — interview Q&A cheat sheet

> Short answers, grounded in the code. Expand only if the interviewer pushes.

---

## Tough questions

### 1. "Your Gemini key is in the frontend. Isn't that a security hole?"

**Yes, and I know why.** `VITE_` variables are baked into the client bundle, so `VITE_GEMINI_API_KEY` is extractable. The correct fix is a server-side proxy (Supabase Edge Function or a small API) that keeps the key server-only, adds per-user quotas, and caches responses. For a personal app I rotate the key and accept the tradeoff until that proxy exists. It is the first item on my security roadmap.

### 2. "How do you stop one user from seeing another user's data?"

**Two layers.** Every query in `src/lib/db.ts` is filtered by the session `user_id` from `getUserId()`. More importantly, Postgres RLS policies enforce ownership on every user table, so a tampered client still cannot read or write another user's rows. The anon key is safe only because RLS is on. Migration 003 exists because three tables had RLS enabled but policies missing on the live database — I verify policies instead of assuming.

### 3. "AI nutrition estimates are often wrong. Why should anyone trust this?"

**The AI never saves silently.** It returns a confidence level, the portion it assumed, and a justification. The user reviews and can correct the dish or portion before saving; corrections are stored (`user_correction`, `source: corrected`). Foods that clash with the saved avoid list get advisory flags. If AI fails, Mifflin-St Jeor/TDEE targets and MET burn estimates keep the app usable. It is an assistant, not medical advice.

### 4. "Tell me about a hard bug or a tradeoff."

**Meal logging changed shape twice.** Migration 007 introduced `meal_log`; 008 moved it to one row per food; 009 added AI confidence, reasoning, and user correction. Existing users could be on older migrations, so `MealLogContext` tracks `pendingMigrations` and `MealLogBanner` tells the user to run them instead of silently dropping data. The tradeoff is extra state and a visible warning, but no data loss and a clear upgrade path.

### 5. "Why build this when MyFitnessPal and meal planners already exist?"

**Because I am the user and I want to own it.** Existing apps are subscription-driven, ad-heavy, and don't connect a family pantry to a weekly plan to a grocery list. I can run this for free on my own Supabase and Gemini keys, shape it around Malaysian food, and share the pantry with my family. The constraint keeps the feature set honest.

### 6. "What would you do next?"

1. Household-shared grocery list and meal plan.
2. Server-side Gemini proxy with quotas and caching.
3. RLS regression tests using two real accounts.
4. Privacy notice and account deletion for PDPA readiness.
5. Pagination and indexes for the feed if the social features come back.

---

## Database talking points

- **Week-aware planner:** `meal_plan` is keyed by concrete `date` + `meal_type`, unique per user, with `meal_plan_user_date_idx`. It started as `day_of_week`; migration 001 moved it to dates so weeks, history, and logging work.
- **Grocery scoping:** `grocery_list.week_start` plus `source` (`plan` or `manual`) prevents one week's list bleeding into another.
- **Meal log granularity:** one row per food, with AI fields and `flag_level`/`flag_reason` for avoid-list clashes.
- **Households:** migration 016 adds `households` and `household_members`; inventory is shared through the `inventory_via_household` policy. Security-definer helpers avoid recursive RLS.
- **Health data:** `health_profiles` (014), `weight_logs` (017), `weekly_checkins` (018), workout taxonomy (019).
- **Integrity:** foreign keys to `auth.users` with `on delete cascade`; CHECK constraints (for example calories ≥ 0); enums for meal types, stock status, goals, and activity types.
- **RLS:** enabled with explicit policies on every user table; migration 003 restored three missing policies on the live database.

---

## Security and PDPA one-liners

- **Good:** RLS on every user table; anon key only; no raw SQL in the client; no `innerHTML` or `eval`; Supabase-managed auth with email/password and Google OAuth; `.env*` gitignored.
- **Gaps:** `VITE_GEMINI_API_KEY` in the bundle; stale service-role comment in `src/lib/db.ts`; plaintext `localStorage` health data; `console.error` may log payloads; hardcoded Supabase URL fallback.
- **OWASP mapping:** A01 broken access control (RLS is the boundary), A02 crypto failures (local cache), A03 injection (parameterized supabase-js), A05 misconfiguration (exposed VITE key), A07 auth (delegated to Supabase), A09 logging (dev-style `console.error`).
- **PDPA:** weight and health data are sensitive personal data. Consent and purpose limitation, access and correction, retention and deletion, security safeguards, and breach notification/DPO duties under the 2024 amendments. Say **"PDPA-aware, not certified"**: the app minimizes collection, but still needs a privacy notice, account deletion flow, and a documented retention policy.

---

## Demo-specific answers

**"What is that Community card on Home?"**

> "The feed is flag-disabled on purpose. The two pillars are the product. Friends and household plumbing stay because the pantry invite flow needs them."

**"Why are plan and grocery not shared with the household?"**

> "The pantry is shared today because that is what my family touches daily. Shared grocery and plan are the next step; I kept the scope tight so the parts I use are reliable."

**"Is this real data?"**

> "Yes — this is my own account. The pantry list is what my family uses. The signed-out preview mode is separate sample data."

**"Why does `db.ts` mention a service-role key?"**

> "That comment is stale. The client uses the anon key and RLS is the boundary. I would fix the comment the next time I touch the file."
