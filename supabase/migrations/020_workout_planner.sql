-- 020 — Workout planner: a reusable exercise menu, a recurring weekly split,
-- and per-date sessions that bridge into `activities` when completed.
--
-- `activities` stays the single journal (burn estimates, streaks, heatmap).
-- The tables below add the structured planner layer: your whiteboard menu
-- (`exercises`), the recurring weekday focus (`workout_split_days`), and the
-- per-date picks (`workout_sessions` + `workout_session_items`).
--
-- Additive and idempotent (safe to re-run).

-- ── Exercise menu ("your whiteboard") ─────────────────────────────────────
create table if not exists exercises (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null,
  category      text not null
    check (category in ('lower_body', 'upper_body', 'core', 'cardio', 'pilates', 'full_body')),
  equipment     text not null default 'bodyweight'
    check (equipment in ('bodyweight', 'dumbbell', 'fabric_band', 'long_pilates_band', 'studio')),
  default_sets  integer not null default 3 check (default_sets > 0),
  default_reps  text not null default '10',
  notes         text,
  created_at    timestamptz not null default now()
);

create index if not exists exercises_user_idx on exercises (user_id);

-- ── Weekly split template (recurring weekday focus) ───────────────────────
create table if not exists workout_split_days (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- 0 = Monday … 6 = Sunday (matches DAYS in src/lib/dates.ts).
  day_of_week  smallint not null check (day_of_week between 0 and 6),
  focus_key    text not null
    check (focus_key in ('lower_body', 'upper_body', 'core', 'cardio', 'pilates', 'full_body', 'cardio_core', 'rest')),
  updated_at   timestamptz not null default now(),
  unique (user_id, day_of_week)
);

-- ── Per-date sessions (planned picks → completed) ─────────────────────────
create table if not exists workout_sessions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  date          date not null,
  focus_key     text not null
    check (focus_key in ('lower_body', 'upper_body', 'core', 'cardio', 'pilates', 'full_body', 'cardio_core', 'rest')),
  duration_min  integer not null default 30 check (duration_min > 0),
  status        text not null default 'planned'
    check (status in ('planned', 'completed', 'skipped')),
  feel          text check (feel is null or feel in ('great', 'good', 'okay', 'tired', 'sore')),
  notes         text,
  activity_id   uuid references activities (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, date)
);

create index if not exists workout_sessions_user_date_idx on workout_sessions (user_id, date);

create table if not exists workout_session_items (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references workout_sessions (id) on delete cascade,
  exercise_id   uuid not null references exercises (id) on delete cascade,
  sets          integer not null default 3 check (sets > 0),
  reps          text not null default '10',
  weight_kg     numeric check (weight_kg is null or weight_kg >= 0),
  is_completed  boolean not null default false,
  position      integer not null default 0,
  unique (session_id, exercise_id)
);

create index if not exists workout_session_items_session_idx on workout_session_items (session_id);

-- ── RLS (own rows; items are owned via their session) ─────────────────────
alter table exercises enable row level security;
alter table workout_split_days enable row level security;
alter table workout_sessions enable row level security;
alter table workout_session_items enable row level security;

drop policy if exists "exercises_all_own" on exercises;
create policy "exercises_all_own" on exercises
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "workout_split_days_all_own" on workout_split_days;
create policy "workout_split_days_all_own" on workout_split_days
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "workout_sessions_all_own" on workout_sessions;
create policy "workout_sessions_all_own" on workout_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "workout_items_via_session_owner" on workout_session_items;
create policy "workout_items_via_session_owner" on workout_session_items
  for all using (
    exists (
      select 1 from workout_sessions s
      where s.id = workout_session_items.session_id and s.user_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from workout_sessions s
      where s.id = workout_session_items.session_id and s.user_id = auth.uid()
    )
  );

-- ── Grants ────────────────────────────────────────────────────────────────
grant usage on schema public to authenticated;
grant select, insert, update, delete
  on exercises, workout_split_days, workout_sessions, workout_session_items
  to authenticated;
