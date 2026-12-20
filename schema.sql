-- ════════════════════════════════════════════════════════════════
--  Base de données de l'appli coaching — à coller UNE fois dans
--  Supabase → SQL Editor → New query → Run
-- ════════════════════════════════════════════════════════════════

-- Profils (1 par compte : toi = coach, tes athlètes = athlete)
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'pending' check (role in ('coach','athlete','pending')),
  name text,
  created_at timestamptz default now()
);

create or replace function public.is_coach() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'coach');
$$;

-- Un athlète en attente ne voit rien tant que la coach ne l'a pas accepté
create or replace function public.is_member() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('coach','athlete'));
$$;

-- Chaque nouveau compte reçoit un profil "pending" : la coach doit l'accepter dans l'appli
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Bibliothèque d'exercices (vidéos)
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  video_url text,
  notes text,
  created_at timestamptz default now()
);

-- Séances du programme de chaque athlète
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles on delete cascade,
  name text not null,
  position int default 0,
  created_at timestamptz default now()
);

create table public.session_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  exercise_id uuid not null references public.exercises on delete cascade,
  position int default 0,
  sets int not null default 3,
  rep_min int not null default 8,
  rep_max int not null default 10,
  rest_sec int not null default 120,
  target_weight numeric,
  note text
);

-- Séries réalisées (charges / reps)
create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles on delete cascade,
  session_id uuid references public.sessions on delete set null,
  exercise_id uuid not null references public.exercises on delete cascade,
  performed_on date not null default current_date,
  set_index int not null default 0,
  weight numeric,
  reps int,
  created_at timestamptz default now()
);
create index on public.set_logs (athlete_id, performed_on);

-- Journal quotidien
create table public.daily_logs (
  athlete_id uuid not null references public.profiles on delete cascade,
  date date not null,
  steps int, calories int, protein numeric, carbs numeric, fat numeric,
  water_l numeric, sleep_h numeric, weight numeric,
  primary key (athlete_id, date)
);

-- Bilans du dimanche
create table public.checkins (
  athlete_id uuid not null references public.profiles on delete cascade,
  week_start date not null,
  remarks text,
  coach_reply text,
  primary key (athlete_id, week_start)
);

-- ── Sécurité : chaque athlète ne voit QUE ses données, toi tu vois tout ──
alter table public.profiles      enable row level security;
alter table public.exercises     enable row level security;
alter table public.sessions      enable row level security;
alter table public.session_items enable row level security;
alter table public.set_logs      enable row level security;
alter table public.daily_logs    enable row level security;
alter table public.checkins      enable row level security;

create policy "profil: soi-même ou coach" on public.profiles for select using (id = auth.uid() or public.is_coach());
create policy "profil: coach modifie" on public.profiles for update using (public.is_coach());

create policy "exos: lecture membres" on public.exercises for select using (public.is_member());
create policy "exos: coach écrit" on public.exercises for all using (public.is_coach()) with check (public.is_coach());

create policy "séances: lecture" on public.sessions for select using (athlete_id = auth.uid() or public.is_coach());
create policy "séances: coach écrit" on public.sessions for all using (public.is_coach()) with check (public.is_coach());

create policy "items: lecture" on public.session_items for select using (
  public.is_coach() or exists (select 1 from public.sessions s where s.id = session_id and s.athlete_id = auth.uid()));
create policy "items: coach écrit" on public.session_items for all using (public.is_coach()) with check (public.is_coach());

create policy "séries: soi ou coach" on public.set_logs for all
  using ((athlete_id = auth.uid() and public.is_member()) or public.is_coach()) with check ((athlete_id = auth.uid() and public.is_member()) or public.is_coach());
create policy "journal: soi ou coach" on public.daily_logs for all
  using ((athlete_id = auth.uid() and public.is_member()) or public.is_coach()) with check ((athlete_id = auth.uid() and public.is_member()) or public.is_coach());
create policy "bilans: soi ou coach" on public.checkins for all
  using ((athlete_id = auth.uid() and public.is_member()) or public.is_coach()) with check ((athlete_id = auth.uid() and public.is_member()) or public.is_coach());

-- ════════════════════════════════════════════════════════════════
--  Pour devenir coach après avoir créé ton compte dans l'appli :
--  update public.profiles set role = 'coach', name = 'Emma'
--  where id = (select id from auth.users where email = 'TON-EMAIL@exemple.com');
-- ════════════════════════════════════════════════════════════════
