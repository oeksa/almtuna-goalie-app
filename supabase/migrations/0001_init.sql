-- Almtuna Goalie – initial schema, helper functions, triggers och RLS-policyer
-- Kör denna fil i Supabase SQL Editor (Dashboard -> SQL Editor -> New query) på projektet
-- kahyhdlrtuivklfxtutu, eller via `supabase db push` efter `supabase link`.

-- =========================================================================
-- 1. ENUMS
-- =========================================================================

create type user_role as enum ('coach', 'goalie');
create type upload_status as enum ('pending', 'uploading', 'done', 'failed');
create type comment_visibility as enum ('private', 'shared');
create type focus_status as enum ('active', 'done');
create type link_request_status as enum ('pending', 'approved', 'rejected');

-- =========================================================================
-- 2. TABELLER
-- =========================================================================

create table users (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique not null references auth.users(id) on delete cascade,
  role user_role not null,
  name text not null,
  email text unique not null,
  created_at timestamptz default now()
);

create table goalies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references users(id) on delete cascade,
  coach_id uuid references users(id) on delete set null,
  created_at timestamptz default now()
);
create index idx_goalies_coach_id on goalies(coach_id);

create table training_sessions (
  id uuid primary key default gen_random_uuid(),
  goalie_id uuid not null references goalies(id) on delete cascade,
  date date not null,
  title text,
  created_at timestamptz default now()
);
create index idx_training_sessions_goalie_id on training_sessions(goalie_id);

-- Videons synlighet: `shared` styr om MÅLVAKTEN (utöver tränaren, som alltid ser allt)
-- får se videon. uploaded_by ser alltid sina egna uppladdningar oavsett `shared`.
create table videos (
  id uuid primary key default gen_random_uuid(),
  training_session_id uuid not null references training_sessions(id) on delete cascade,
  uploaded_by uuid not null references users(id),
  r2_key text not null,
  upload_status upload_status not null default 'pending',
  shared boolean not null default false,
  shared_at timestamptz,
  created_at timestamptz default now()
);
create index idx_videos_training_session_id on videos(training_session_id);

-- Per-tränare redigerbar lista av tagg-typer, förifylld med standardlistan.
create table tag_types (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references users(id) on delete cascade,
  key text not null,
  label text not null,
  is_default boolean not null default false,
  created_at timestamptz default now(),
  unique (coach_id, key)
);

create table tags (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references videos(id) on delete cascade,
  timestamp_seconds numeric not null,
  tag_type text not null,
  created_by uuid not null references users(id),
  created_at timestamptz default now()
);
create index idx_tags_video_id on tags(video_id);

create table comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid references videos(id) on delete cascade,
  training_session_id uuid references training_sessions(id) on delete cascade,
  timestamp_seconds numeric,
  text text not null,
  visibility comment_visibility not null default 'private',
  created_by uuid not null references users(id),
  created_at timestamptz default now(),
  check (video_id is not null or training_session_id is not null)
);
create index idx_comments_video_id on comments(video_id);
create index idx_comments_training_session_id on comments(training_session_id);

create table focus_areas (
  id uuid primary key default gen_random_uuid(),
  goalie_id uuid not null references goalies(id) on delete cascade,
  text text not null,
  status focus_status not null default 'active',
  created_at timestamptz default now()
);
create index idx_focus_areas_goalie_id on focus_areas(goalie_id);

create table focus_area_links (
  focus_area_id uuid not null references focus_areas(id) on delete cascade,
  tag_id uuid references tags(id) on delete cascade,
  comment_id uuid references comments(id) on delete cascade,
  primary key (focus_area_id, tag_id, comment_id)
);

create table bookmarks (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references videos(id) on delete cascade,
  timestamp_seconds numeric not null,
  created_by uuid not null references users(id),
  created_at timestamptz default now()
);
create index idx_bookmarks_video_id on bookmarks(video_id);

create table drawings (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references videos(id) on delete cascade,
  timestamp_seconds numeric not null,
  layer_data jsonb not null, -- vektordata: pilar, cirklar, linjer, frihand
  created_by uuid not null references users(id),
  created_at timestamptz default now()
);
create index idx_drawings_video_id on drawings(video_id);

-- Koppling målvakt <-> tränare vid självregistrering
create table invite_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  coach_id uuid not null references users(id) on delete cascade,
  used_by uuid references users(id),
  created_at timestamptz default now(),
  used_at timestamptz
);
create index idx_invite_codes_coach_id on invite_codes(coach_id);

create table pending_coach_emails (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references users(id) on delete cascade,
  email text not null,
  created_at timestamptz default now()
);
create index idx_pending_coach_emails_coach_id on pending_coach_emails(coach_id);
create index idx_pending_coach_emails_email on pending_coach_emails(email);

create table link_requests (
  id uuid primary key default gen_random_uuid(),
  goalie_user_id uuid not null references users(id) on delete cascade,
  coach_id uuid not null references users(id) on delete cascade,
  status link_request_status not null default 'pending',
  created_at timestamptz default now(),
  resolved_at timestamptz
);
create unique index idx_link_requests_pending_unique
  on link_requests(goalie_user_id, coach_id)
  where status = 'pending';

-- =========================================================================
-- 3. HELPERFUNKTIONER
-- =========================================================================

-- Returnerar public.users.id för den inloggade auth-anv√§ndaren.
-- SECURITY DEFINER s√• att den kan l√§sa users-tabellen utan att triggra RLS-rekursion.
create or replace function app_user_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select id from public.users where auth_id = auth.uid();
$$;

grant execute on function app_user_id() to authenticated;

-- =========================================================================
-- 4. SIGNUP-TRIGGER: skapar users/goalies-rad + auto-koppling till tränare
-- =========================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_role user_role;
  v_code text;
  v_coach_id uuid;
begin
  v_role := (new.raw_user_meta_data->>'role')::user_role;

  insert into public.users (auth_id, role, name, email)
  values (
    new.id,
    v_role,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.email
  )
  returning id into v_user_id;

  if v_role = 'coach' then
    -- Förifyll standardlistan av tagg-typer för den nya tränaren.
    insert into public.tag_types (coach_id, key, label, is_default) values
      (v_user_id, 'grundposition', 'Grundposition', true),
      (v_user_id, 'forflyttning', 'Förflyttning', true),
      (v_user_id, 'butterfly', 'Butterfly', true),
      (v_user_id, 'sidledsrorelse', 'Sidledsrörelse', true),
      (v_user_id, 'retur', 'Retur', true),
      (v_user_id, 'atergang_utgangsposition', 'Återgång till utgångsposition', true),
      (v_user_id, 'positionsval', 'Positionsval', true),
      (v_user_id, 'puckfoljning', 'Puckföljning', true),
      (v_user_id, 'skymning', 'Skymning', true),
      (v_user_id, 'passning', 'Passning', true),
      (v_user_id, 'skottvinkel', 'Skottvinkel', true),
      (v_user_id, 'beslut_efter_raddning', 'Beslut efter räddning', true);
  end if;

  if v_role = 'goalie' then
    insert into public.goalies (user_id) values (v_user_id);

    -- 1) Inbjudningskod angiven vid registrering
    v_code := new.raw_user_meta_data->>'invite_code';
    if v_code is not null and v_code <> '' then
      select coach_id into v_coach_id from public.invite_codes
        where code = v_code and used_by is null;

      if v_coach_id is not null then
        update public.goalies set coach_id = v_coach_id where user_id = v_user_id;
        update public.invite_codes set used_by = v_user_id, used_at = now() where code = v_code;
      end if;
    end if;

    -- 2) Annars: förhandsregistrerad e-post hos en tränare
    if v_coach_id is null then
      select coach_id into v_coach_id from public.pending_coach_emails
        where email = new.email limit 1;

      if v_coach_id is not null then
        update public.goalies set coach_id = v_coach_id where user_id = v_user_id;
        delete from public.pending_coach_emails where email = new.email;
      end if;
    end if;
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================================================================
-- 5. RPC-FUNKTIONER för korsande skrivningar (kringgår RLS med egna kontroller)
-- =========================================================================

-- Målvakt anger en kod efter registrering (om ingen angavs vid signup).
create or replace function redeem_invite_code(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := app_user_id();
  v_coach_id uuid;
  v_used_by uuid;
begin
  if v_caller_id is null then
    raise exception 'Inte inloggad';
  end if;

  select coach_id, used_by into v_coach_id, v_used_by
    from invite_codes where code = p_code;

  if v_coach_id is null then
    raise exception 'Ogiltig kod';
  end if;
  if v_used_by is not null then
    raise exception 'Koden är redan använd';
  end if;

  update goalies set coach_id = v_coach_id where user_id = v_caller_id;
  update invite_codes set used_by = v_caller_id, used_at = now() where code = p_code;
end;
$$;

grant execute on function redeem_invite_code(text) to authenticated;

-- Tränare genererar en ny inbjudningskod.
create or replace function generate_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := app_user_id();
  v_role user_role;
  v_code text;
begin
  select role into v_role from users where id = v_caller_id;
  if v_role is distinct from 'coach' then
    raise exception 'Endast tränare kan skapa inbjudningskoder';
  end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into invite_codes (code, coach_id) values (v_code, v_caller_id);
  return v_code;
end;
$$;

grant execute on function generate_invite_code() to authenticated;

-- Målvakt skickar en kopplingsbegäran till en tränare via e-post.
create or replace function create_link_request(p_coach_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := app_user_id();
  v_coach_id uuid;
begin
  if v_caller_id is null then
    raise exception 'Inte inloggad';
  end if;

  select id into v_coach_id from users where email = p_coach_email and role = 'coach';
  if v_coach_id is null then
    raise exception 'Ingen tränare hittades med den e-postadressen';
  end if;

  insert into link_requests (goalie_user_id, coach_id)
  values (v_caller_id, v_coach_id)
  on conflict do nothing;
end;
$$;

grant execute on function create_link_request(text) to authenticated;

-- Tränare godkänner eller avslår en kopplingsbegäran.
create or replace function resolve_link_request(p_request_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := app_user_id();
  v_req_coach_id uuid;
  v_goalie_user_id uuid;
  v_status link_request_status;
begin
  select coach_id, goalie_user_id, status
    into v_req_coach_id, v_goalie_user_id, v_status
    from link_requests where id = p_request_id;

  if v_req_coach_id is null then
    raise exception 'Begäran hittades inte';
  end if;
  if v_req_coach_id <> v_caller_id then
    raise exception 'Inte behörig';
  end if;
  if v_status <> 'pending' then
    raise exception 'Begäran är redan hanterad';
  end if;

  if p_approve then
    update goalies set coach_id = v_req_coach_id where user_id = v_goalie_user_id;
    update link_requests set status = 'approved', resolved_at = now() where id = p_request_id;
  else
    update link_requests set status = 'rejected', resolved_at = now() where id = p_request_id;
  end if;
end;
$$;

grant execute on function resolve_link_request(uuid, boolean) to authenticated;

-- =========================================================================
-- 6. ROW LEVEL SECURITY
-- =========================================================================

alter table users enable row level security;
alter table goalies enable row level security;
alter table training_sessions enable row level security;
alter table videos enable row level security;
alter table tag_types enable row level security;
alter table tags enable row level security;
alter table comments enable row level security;
alter table focus_areas enable row level security;
alter table focus_area_links enable row level security;
alter table bookmarks enable row level security;
alter table drawings enable row level security;
alter table invite_codes enable row level security;
alter table pending_coach_emails enable row level security;
alter table link_requests enable row level security;

-- ---- users -----------------------------------------------------------
create policy users_select_own on users for select
  using (auth_id = auth.uid());

create policy users_select_linked_goalie_by_coach on users for select
  using (
    role = 'goalie'
    and exists (select 1 from goalies g where g.user_id = users.id and g.coach_id = app_user_id())
  );

create policy users_select_coach_by_goalie on users for select
  using (
    role = 'coach'
    and exists (select 1 from goalies g where g.coach_id = users.id and g.user_id = app_user_id())
  );

-- Så att en tränare kan se namn/e-post på den som skickat en kopplingsbegäran,
-- även innan den är godkänd (goalies.coach_id är ännu inte satt vid det laget).
create policy users_select_requester_by_coach on users for select
  using (
    role = 'goalie'
    and exists (
      select 1 from link_requests lr
      where lr.goalie_user_id = users.id
        and lr.coach_id = app_user_id()
        and lr.status = 'pending'
    )
  );

create policy users_update_own on users for update
  using (auth_id = auth.uid())
  with check (auth_id = auth.uid());

-- ---- goalies -----------------------------------------------------------
-- Alla skrivningar (koppling till tränare) sker via RPC/trigger (SECURITY DEFINER).
-- Inga insert/update/delete-policyer för vanliga klienter.
create policy goalies_select_own on goalies for select
  using (user_id = app_user_id());

create policy goalies_select_by_coach on goalies for select
  using (coach_id = app_user_id());

-- ---- training_sessions ---------------------------------------------------
create policy training_sessions_select on training_sessions for select
  using (
    exists (
      select 1 from goalies g
      where g.id = training_sessions.goalie_id
        and (g.user_id = app_user_id() or g.coach_id = app_user_id())
    )
  );

create policy training_sessions_write on training_sessions for all
  using (
    exists (
      select 1 from goalies g
      where g.id = training_sessions.goalie_id
        and (g.user_id = app_user_id() or g.coach_id = app_user_id())
    )
  )
  with check (
    exists (
      select 1 from goalies g
      where g.id = training_sessions.goalie_id
        and (g.user_id = app_user_id() or g.coach_id = app_user_id())
    )
  );

-- ---- videos ---------------------------------------------------------
-- Tränaren ser alltid allt för sina målvakter. Målvakten ser sina egna
-- uppladdningar samt allt tränaren markerat som delat (`shared`).
create policy videos_select on videos for select
  using (
    exists (
      select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
      where ts.id = videos.training_session_id and g.coach_id = app_user_id()
    )
    or exists (
      select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
      where ts.id = videos.training_session_id and g.user_id = app_user_id()
        and (videos.shared or videos.uploaded_by = app_user_id())
    )
  );

create policy videos_insert on videos for insert
  with check (
    uploaded_by = app_user_id()
    and exists (
      select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
      where ts.id = videos.training_session_id
        and (g.coach_id = app_user_id() or g.user_id = app_user_id())
    )
  );

-- Uppdatering (status, koppling om, delningsflagga) av uploader eller tränaren.
-- OBS: appens UI visar delningsväxeln enbart för tränaren – detta är en
-- app-lagers-avgränsning i V1, inte en kolumnspecifik DB-regel.
create policy videos_update on videos for update
  using (
    uploaded_by = app_user_id()
    or exists (
      select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
      where ts.id = videos.training_session_id and g.coach_id = app_user_id()
    )
  )
  with check (
    -- Om uploadern gör ändringen (t.ex. byter träningspass) måste MÅLET
    -- fortfarande ligga inom deras egen räckvidd – annars kunde en målvakt
    -- peka om sin video till en annan målvakts träningspass.
    (
      uploaded_by = app_user_id()
      and exists (
        select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
        where ts.id = videos.training_session_id
          and (g.coach_id = app_user_id() or g.user_id = app_user_id())
      )
    )
    or exists (
      select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
      where ts.id = videos.training_session_id and g.coach_id = app_user_id()
    )
  );

-- Ingen delete-policy: radering görs via server-route (service role) så att
-- R2-filen garanterat tas bort samtidigt som DB-raden.

-- ---- tag_types --------------------------------------------------------
create policy tag_types_select on tag_types for select
  using (
    coach_id = app_user_id()
    or exists (select 1 from goalies g where g.coach_id = tag_types.coach_id and g.user_id = app_user_id())
  );

create policy tag_types_write on tag_types for all
  using (coach_id = app_user_id())
  with check (coach_id = app_user_id());

-- ---- tags --------------------------------------------------------------
-- Endast tränaren taggar. Målvakten ser taggar på videor som är delade.
create policy tags_select on tags for select
  using (
    exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = tags.video_id and g.coach_id = app_user_id()
    )
    or exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = tags.video_id and v.shared and g.user_id = app_user_id()
    )
  );

create policy tags_write on tags for all
  using (
    created_by = app_user_id()
    and exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = tags.video_id and g.coach_id = app_user_id()
    )
  )
  with check (
    created_by = app_user_id()
    and exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = tags.video_id and g.coach_id = app_user_id()
    )
  );

-- ---- comments -----------------------------------------------------------
-- Tränaren ser alltid allt för sina målvakter. Målvakten ser sina egna
-- kommentarer samt allt som är markerat `shared`.
create policy comments_select on comments for select
  using (
    exists (
      select 1 from goalies g
      left join training_sessions ts on ts.id = comments.training_session_id
      left join videos v on v.id = comments.video_id
      left join training_sessions ts2 on ts2.id = v.training_session_id
      where g.coach_id = app_user_id()
        and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
    )
    or created_by = app_user_id()
    or (
      comments.visibility = 'shared'
      and exists (
        select 1 from goalies g
        left join training_sessions ts on ts.id = comments.training_session_id
        left join videos v on v.id = comments.video_id
        left join training_sessions ts2 on ts2.id = v.training_session_id
        where g.user_id = app_user_id()
          and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
      )
    )
  );

create policy comments_insert on comments for insert
  with check (
    created_by = app_user_id()
    and (
      exists (
        select 1 from training_sessions ts join goalies g on g.id = ts.goalie_id
        where ts.id = comments.training_session_id
          and (g.coach_id = app_user_id() or g.user_id = app_user_id())
      )
      or exists (
        select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
          join goalies g on g.id = ts.goalie_id
        where v.id = comments.video_id
          and (g.coach_id = app_user_id() or g.user_id = app_user_id())
      )
    )
  );

create policy comments_update on comments for update
  using (
    created_by = app_user_id()
    or exists (
      select 1 from goalies g
      left join training_sessions ts on ts.id = comments.training_session_id
      left join videos v on v.id = comments.video_id
      left join training_sessions ts2 on ts2.id = v.training_session_id
      where g.coach_id = app_user_id()
        and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
    )
  )
  with check (
    -- Om skaparen gör ändringen måste MÅLET (efter uppdatering) fortfarande
    -- ligga inom deras egen räckvidd – annars kunde en målvakt peka om sin
    -- kommentar till en video/session som inte är deras.
    (
      created_by = app_user_id()
      and exists (
        select 1 from goalies g
        left join training_sessions ts on ts.id = comments.training_session_id
        left join videos v on v.id = comments.video_id
        left join training_sessions ts2 on ts2.id = v.training_session_id
        where (g.coach_id = app_user_id() or g.user_id = app_user_id())
          and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
      )
    )
    or exists (
      select 1 from goalies g
      left join training_sessions ts on ts.id = comments.training_session_id
      left join videos v on v.id = comments.video_id
      left join training_sessions ts2 on ts2.id = v.training_session_id
      where g.coach_id = app_user_id()
        and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
    )
  );

create policy comments_delete on comments for delete
  using (
    created_by = app_user_id()
    or exists (
      select 1 from goalies g
      left join training_sessions ts on ts.id = comments.training_session_id
      left join videos v on v.id = comments.video_id
      left join training_sessions ts2 on ts2.id = v.training_session_id
      where g.coach_id = app_user_id()
        and (g.id = ts.goalie_id or g.id = ts2.goalie_id)
    )
  );

-- ---- focus_areas ---------------------------------------------------------
-- Tränaren sätter fokusområden, målvakten ser sina egna (ingen delningsväxel).
create policy focus_areas_select on focus_areas for select
  using (
    exists (select 1 from goalies g where g.id = focus_areas.goalie_id and g.user_id = app_user_id())
    or exists (select 1 from goalies g where g.id = focus_areas.goalie_id and g.coach_id = app_user_id())
  );

create policy focus_areas_write on focus_areas for all
  using (exists (select 1 from goalies g where g.id = focus_areas.goalie_id and g.coach_id = app_user_id()))
  with check (exists (select 1 from goalies g where g.id = focus_areas.goalie_id and g.coach_id = app_user_id()));

-- ---- focus_area_links -----------------------------------------------------
create policy focus_area_links_all on focus_area_links for all
  using (
    exists (
      select 1 from focus_areas fa join goalies g on g.id = fa.goalie_id
      where fa.id = focus_area_links.focus_area_id and g.coach_id = app_user_id()
    )
  )
  with check (
    exists (
      select 1 from focus_areas fa join goalies g on g.id = fa.goalie_id
      where fa.id = focus_area_links.focus_area_id and g.coach_id = app_user_id()
    )
  );

-- ---- bookmarks ------------------------------------------------------------
create policy bookmarks_select on bookmarks for select
  using (
    created_by = app_user_id()
    or exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = bookmarks.video_id and g.coach_id = app_user_id()
    )
    or exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = bookmarks.video_id and v.shared and g.user_id = app_user_id()
    )
  );

create policy bookmarks_insert on bookmarks for insert
  with check (
    created_by = app_user_id()
    and exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = bookmarks.video_id
        and (
          g.coach_id = app_user_id()
          or (g.user_id = app_user_id() and (v.shared or v.uploaded_by = app_user_id()))
        )
    )
  );

create policy bookmarks_delete on bookmarks for delete
  using (created_by = app_user_id());

-- ---- drawings ------------------------------------------------------------
-- Samma synlighetsmodell som tags: tränaren ser allt, målvakten ser
-- ritningar på videor som är delade. Endast tränaren ritar (V1).
create policy drawings_select on drawings for select
  using (
    exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = drawings.video_id and g.coach_id = app_user_id()
    )
    or exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = drawings.video_id and v.shared and g.user_id = app_user_id()
    )
  );

create policy drawings_write on drawings for all
  using (
    created_by = app_user_id()
    and exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = drawings.video_id and g.coach_id = app_user_id()
    )
  )
  with check (
    created_by = app_user_id()
    and exists (
      select 1 from videos v join training_sessions ts on ts.id = v.training_session_id
        join goalies g on g.id = ts.goalie_id
      where v.id = drawings.video_id and g.coach_id = app_user_id()
    )
  );

-- ---- invite_codes / pending_coach_emails / link_requests -------------------
-- Skrivningar sker i huvudsak via RPC (security definer). Policyer nedan är
-- försvar-i-djup för direkta select/insert från klienten.
create policy invite_codes_select on invite_codes for select
  using (coach_id = app_user_id());

create policy invite_codes_insert on invite_codes for insert
  with check (coach_id = app_user_id());

create policy pending_coach_emails_select on pending_coach_emails for select
  using (coach_id = app_user_id());

create policy pending_coach_emails_insert on pending_coach_emails for insert
  with check (coach_id = app_user_id());

create policy pending_coach_emails_delete on pending_coach_emails for delete
  using (coach_id = app_user_id());

create policy link_requests_select on link_requests for select
  using (goalie_user_id = app_user_id() or coach_id = app_user_id());

create policy link_requests_insert on link_requests for insert
  with check (goalie_user_id = app_user_id());
