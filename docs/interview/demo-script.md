# MealKit — 6-minute demo run sheet

> Use your own account. The app should feel lived-in, not freshly seeded.
> Rehearse once with the exact clicks below; keep `slides.md` and `architecture.md` open in separate windows.

---

## Pre-demo checklist (do this the day before)

- [ ] Signed in with your own account.
- [ ] Profile complete: age, sex, height, weight, goal, activity level. Targets appear on Home.
- [ ] At least 3 meals in the library, with ingredients.
- [ ] 5–8 pantry items, including one `low` and one `out`.
- [ ] Household created (e.g. "Our kitchen") and the invite link copied.
- [ ] 1–2 meal-plan slots filled for the current week.
- [ ] Grocery list generated for the current week.
- [ ] One completed activity and one planned activity for today.
- [ ] One weigh-in in the last week.
- [ ] One AI meal estimate tested; you know what the fallback looks like.
- [ ] Browser tabs open: app, slides, architecture. Phone hotspot ready if the venue Wi-Fi is unreliable.

**Do not open:** the Community card at the bottom of Home, HowTo Step 09, `/community`, or `/plans`. The social feed is flag-disabled; it is not part of the two-pillar story.

---

## Run sheet

| Time | Screen | Do | Say |
|---|---|---|---|
| 0:00–0:40 | Slide 3 | Point to the two halves | "MealKit has two halves: the kitchen — what you have — and the body — what you eat and do. The weekly plan is the loop between them. I built it because I wanted one app I own, that fits my family's pantry and Malaysian food, and runs free on my own keys." |
| 0:40–1:20 | `/` Home | Scroll to the Kitchen card; point at stock counts, grocery left, saved meals | "This is the morning view: what I've eaten, what I've burned, what's planned, and what's in the kitchen. Everything is user-scoped; RLS backs it up in Postgres." |
| 1:20–2:00 | `/kitchen/inventory` | Show stock statuses, staples, household panel, invite link | "The pantry is shared with my family. One list, everyone edits it. Stock status drives the grocery list later." |
| 2:00–2:40 | `/plan` | Switch weeks; assign a meal to a slot; mention servings | "The planner is week-aware. A slot is unique per user, date, and meal type, so the same day can't be double-booked." |
| 2:40–3:10 | `/kitchen/grocery` | Generate the list; tick one item; point at `plan` vs `manual` | "The grocery list is derived from the plan, and inventory-aware. I'm not typing ingredients twice." |
| 3:10–3:50 | `/profile` → `/` | Show targets; log a meal with AI; show confidence and justification; correct a portion | "Targets come from Mifflin-St Jeor and my activity level. The AI proposes the meal estimate, but I confirm it before it is saved. If AI fails, the deterministic targets still work." |
| 3:50–4:30 | `/activity` | Log "Badminton, 60 min, moderate"; show the live estimate; set a future date to show `Planned` | "Burn is MET × weight × time. A future date is a plan, not a log — the same form handles both." |
| 4:30–5:10 | `/progress` | Add a weigh-in; run the weekly check-in; show the rating and next steps | "The check-in turns the week into a rating and next steps. The report is saved with the snapshot, so it doesn't drift." |
| 5:10–6:00 | Slide 4 → 8 | Architecture, then close | "One SPA, one Postgres with RLS, optional AI with fallbacks. I cut the social feed on purpose. Next: shared grocery and plan for the household, and a server-side AI proxy." |

---

## Fallbacks if a section is empty

- **No household:** create "Our kitchen" live. Then open Invite and copy the link.
- **No friends for the invite modal:** use "Copy invite link"; family joins through the link.
- **Empty inventory:** add "Eggs" from the staples row live.
- **No plan slots:** assign one meal to today's dinner live.
- **No grocery list:** generate it live from the plan.
- **AI fails or is slow:** type the calories and macros manually. Say: "AI is optional; the targets and burn estimate are deterministic."
- **No weigh-in:** add one live.
- **No weekly check-in:** run it live if there is enough data; otherwise show last week's.

---

## If asked about the unfinished bits

**Home Community card / HowTo Step 09 / Plans**

> "The social feed is flag-disabled on purpose. The two pillars are the product. Friends and household plumbing stay because the pantry invite flow needs them. Group plans are there, but I don't demo them."

**Why the plan and grocery list are not shared with the household**

> "The pantry is shared today because that is the part my family touches daily. Shared grocery and plan are the next step; I kept the scope tight so the parts I use are reliable."

**Why the Gemini key is in the frontend**

> "Known gap. `VITE_` variables are public. The fix is a server-side proxy with per-user quotas; for a personal app I rotate the key and accept the tradeoff until then."

---

## Closing line

"Two halves, one loop. It's small on purpose — because I use it every day."
