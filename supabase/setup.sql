-- ONE-SHOT SETUP: paste this whole file into Supabase → SQL Editor → Run.
-- (Generated from supabase/migrations/*.sql — edit those, not this file.)

-- ===== supabase/migrations/20261214000001_init.sql
-- ============================================================================
--  Publisher platform: schema, permissions (RLS) and workflow functions.
--  Run once in Supabase: SQL Editor → paste → Run  (or `supabase db push`).
--
--  Security model: the website code is public, so every rule lives here.
--  Clients never update submissions or stages directly: they call the
--  functions below, which check who the caller is and what they may do.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Profiles and roles
-- ---------------------------------------------------------------------------
-- Staff roles: owner (all powers), reviewer (reading committee),
-- proofreader, formatter (interior layout), designer (cover).
-- A user with no role is an author.

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null default '',
  full_name   text not null default '' check (char_length(full_name) <= 120),
  phone       text not null default '' check (char_length(phone) <= 40),
  roles       text[] not null default '{}',
  created_at  timestamptz not null default now(),
  constraint profiles_roles_valid check (
    roles <@ array['owner','reviewer','proofreader','formatter','designer']::text[]
  )
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    left(coalesce(new.raw_user_meta_data ->> 'phone', ''), 40)
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.my_roles()
returns text[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select roles from public.profiles where id = auth.uid()), '{}'::text[])
$$;

create or replace function public.is_owner()
returns boolean language sql stable as $$
  select 'owner' = any(public.my_roles())
$$;

create or replace function public.is_staff()
returns boolean language sql stable as $$
  select cardinality(public.my_roles()) > 0
$$;

-- The owner can act as any role.
create or replace function public.can_act_as(r text)
returns boolean language sql stable as $$
  select r = any(public.my_roles()) or 'owner' = any(public.my_roles())
$$;

-- ---------------------------------------------------------------------------
-- 2. Settings (pricing table and site texts), editable by the owner
-- ---------------------------------------------------------------------------
create table public.settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 3. Published books (public catalog)
-- ---------------------------------------------------------------------------
create table public.books (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title         text not null check (char_length(title) between 1 and 200),
  author_name   text not null check (char_length(author_name) between 1 and 200),
  description   text not null default '',
  category      text not null default '',
  cover_path    text,
  price         numeric(10,2),
  pages         int check (pages is null or pages > 0),
  isbn          text not null default '',
  publish_year  int,
  buy_url       text not null default '',
  is_published  boolean not null default false,
  featured      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. Production stage templates (the owner edits the list and order)
-- ---------------------------------------------------------------------------
create table public.stage_templates (
  id           uuid primary key default gen_random_uuid(),
  position     int not null,
  name         text not null check (char_length(name) between 1 and 120),
  description  text not null default '',
  role         text not null check (role in ('owner','reviewer','proofreader','formatter','designer','author')),
  active       boolean not null default true
);

-- ---------------------------------------------------------------------------
-- 5. Submissions (publishing requests)
-- ---------------------------------------------------------------------------
create table public.submissions (
  id             uuid primary key default gen_random_uuid(),
  ref            bigint generated always as identity unique,
  author_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 200),
  genre          text not null default '' check (char_length(genre) <= 80),
  synopsis       text not null default '' check (char_length(synopsis) <= 5000),
  author_bio     text not null default '' check (char_length(author_bio) <= 3000),
  options        jsonb not null default '{}',
  quote          jsonb,
  final_price    numeric(12,2),
  status         text not null default 'submitted'
                 check (status in ('submitted','under_review','rejected','in_production','completed','cancelled')),
  decision_note  text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index submissions_author_idx on public.submissions (author_id);
create index submissions_status_idx on public.submissions (status);

-- ---------------------------------------------------------------------------
-- 6. Production stages of one accepted submission
-- ---------------------------------------------------------------------------
create table public.production_stages (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.submissions (id) on delete cascade,
  position       int not null,
  name           text not null,
  description    text not null default '',
  role           text not null,
  status         text not null default 'pending'
                 check (status in ('pending','in_progress','changes_requested','done')),
  note           text not null default '' check (char_length(note) <= 4000),
  started_at     timestamptz,
  completed_at   timestamptz,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references public.profiles (id) on delete set null
);
create index production_stages_submission_idx on public.production_stages (submission_id, position);
create index production_stages_role_idx on public.production_stages (role, status);

-- ---------------------------------------------------------------------------
-- 7. Timeline events (what the author sees happening, live)
-- ---------------------------------------------------------------------------
create table public.events (
  id                 bigint generated always as identity primary key,
  submission_id      uuid not null references public.submissions (id) on delete cascade,
  stage_id           uuid references public.production_stages (id) on delete cascade,
  actor_id           uuid references public.profiles (id) on delete set null,
  actor_name         text not null default '',
  kind               text not null,
  message            text not null,
  visible_to_author  boolean not null default true,
  created_at         timestamptz not null default now()
);
create index events_submission_idx on public.events (submission_id, created_at);

-- ---------------------------------------------------------------------------
-- 8. Messages between author and staff (internal = staff only)
-- ---------------------------------------------------------------------------
create table public.messages (
  id             bigint generated always as identity primary key,
  submission_id  uuid not null references public.submissions (id) on delete cascade,
  sender_id      uuid default auth.uid() references public.profiles (id) on delete set null,
  sender_name    text not null default '',
  from_staff     boolean not null default false,
  internal       boolean not null default false,
  body           text not null check (char_length(body) between 1 and 4000),
  created_at     timestamptz not null default now()
);
create index messages_submission_idx on public.messages (submission_id, created_at);

-- ---------------------------------------------------------------------------
-- 9. Files (stored in Cloudflare R2; rows written only by the `files` function)
-- ---------------------------------------------------------------------------
create table public.files (
  id                 uuid primary key default gen_random_uuid(),
  submission_id      uuid not null references public.submissions (id) on delete cascade,
  stage_id           uuid references public.production_stages (id) on delete set null,
  kind               text not null check (kind in ('manuscript','stage','author')),
  object_key         text not null unique,
  filename           text not null,
  size               bigint not null default 0,
  mime               text not null default '',
  uploaded_by        uuid references public.profiles (id) on delete set null,
  uploader_name      text not null default '',
  visible_to_author  boolean not null default true,
  status             text not null default 'pending' check (status in ('pending','ready')),
  created_at         timestamptz not null default now()
);
create index files_submission_idx on public.files (submission_id);

-- ============================================================================
--  Helpers
-- ============================================================================
create or replace function public.is_submission_author(p_submission uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.submissions s where s.id = p_submission and s.author_id = auth.uid())
$$;

create or replace function public.my_name()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(nullif((select full_name from public.profiles where id = auth.uid()), ''),
                  (select email from public.profiles where id = auth.uid()), '')
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger books_touch before update on public.books
  for each row execute function public.touch_updated_at();
create trigger submissions_touch before update on public.submissions
  for each row execute function public.touch_updated_at();

create or replace function public.log_event(
  p_submission uuid, p_stage uuid, p_kind text, p_message text, p_visible boolean default true)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.events (submission_id, stage_id, actor_id, actor_name, kind, message, visible_to_author)
  values (p_submission, p_stage, auth.uid(), public.my_name(), p_kind, p_message, p_visible)
$$;

-- ============================================================================
--  Price quote (single source of truth: the calculator on the site calls it)
-- ============================================================================
create or replace function public.compute_quote(p_options jsonb)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  cfg        jsonb := (select value from public.settings where key = 'pricing');
  v_pages    int;
  v_copies   int;
  v_size     jsonb;
  v_paper    jsonb;
  v_cover    jsonb;
  v_interior jsonb;
  v_service  jsonb;
  v_selected text[];
  v_per_copy numeric;
  v_printing numeric;
  v_disc_pct numeric := 0;
  v_discount numeric;
  v_services numeric := 0;
  v_lines    jsonb := '[]'::jsonb;
  v_fee      numeric;
  v_total    numeric;
  v_line     numeric;
begin
  if cfg is null then raise exception 'pricing not configured'; end if;

  begin
    v_pages  := (p_options ->> 'pages')::int;
    v_copies := (p_options ->> 'copies')::int;
  exception when others then
    raise exception 'invalid number';
  end;
  if v_pages is null or v_pages < coalesce((cfg ->> 'min_pages')::int, 16)
     or v_pages > coalesce((cfg ->> 'max_pages')::int, 2000) then
    raise exception 'pages out of range';
  end if;
  if v_copies is null or v_copies < coalesce((cfg ->> 'min_copies')::int, 1)
     or v_copies > coalesce((cfg ->> 'max_copies')::int, 100000) then
    raise exception 'copies out of range';
  end if;

  select t.v into v_size     from jsonb_array_elements(cfg -> 'sizes')    as t(v) where t.v ->> 'id' = p_options ->> 'size';
  select t.v into v_paper    from jsonb_array_elements(cfg -> 'papers')   as t(v) where t.v ->> 'id' = p_options ->> 'paper';
  select t.v into v_cover    from jsonb_array_elements(cfg -> 'covers')   as t(v) where t.v ->> 'id' = p_options ->> 'cover';
  select t.v into v_interior from jsonb_array_elements(cfg -> 'interior') as t(v) where t.v ->> 'id' = p_options ->> 'interior';
  if v_size is null or v_paper is null or v_cover is null or v_interior is null then
    raise exception 'unknown option';
  end if;

  v_per_copy := v_pages * (v_size ->> 'page_cost')::numeric
                        * (v_paper ->> 'factor')::numeric
                        * (v_interior ->> 'factor')::numeric
              + (v_cover ->> 'cost')::numeric;
  v_printing := v_per_copy * v_copies;

  select coalesce(max((t.v ->> 'percent')::numeric), 0) into v_disc_pct
    from jsonb_array_elements(coalesce(cfg -> 'discounts', '[]')) as t(v)
   where v_copies >= (t.v ->> 'from')::int;
  v_discount := round(v_printing * v_disc_pct / 100);

  select coalesce(array_agg(x), '{}') into v_selected
    from jsonb_array_elements_text(coalesce(p_options -> 'services', '[]')) x;

  for v_service in select * from jsonb_array_elements(coalesce(cfg -> 'services', '[]')) loop
    if coalesce((v_service ->> 'required')::boolean, false) or (v_service ->> 'id') = any(v_selected) then
      v_line := coalesce((v_service ->> 'fixed')::numeric, 0)
              + coalesce((v_service ->> 'per_page')::numeric, 0) * v_pages;
      v_services := v_services + v_line;
      v_lines := v_lines || jsonb_build_object('id', v_service ->> 'id', 'name', v_service ->> 'name', 'amount', round(v_line));
    end if;
  end loop;

  v_fee   := round((v_printing - v_discount) * coalesce((cfg ->> 'publisher_margin_percent')::numeric, 0) / 100);
  v_total := round(v_printing - v_discount + v_services + v_fee);

  return jsonb_build_object(
    'pages', v_pages,
    'copies', v_copies,
    'per_copy_print', round(v_per_copy, 2),
    'printing', round(v_printing),
    'discount_percent', v_disc_pct,
    'discount', v_discount,
    'services', v_lines,
    'services_total', round(v_services),
    'publisher_fee', v_fee,
    'publisher_share', round(v_services + v_fee),
    'total', v_total,
    'per_copy_total', round(v_total / v_copies, 2),
    'currency', coalesce(cfg ->> 'currency', 'DZD')
  );
end $$;

-- Public entry point for the calculator.
create or replace function public.quote(p_options jsonb)
returns jsonb language sql stable as $$ select public.compute_quote(p_options) $$;

-- ============================================================================
--  Submission lifecycle
-- ============================================================================
create or replace function public.submissions_before_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.author_id is distinct from auth.uid() then raise exception 'not allowed'; end if;
  new.status        := 'submitted';
  new.final_price   := null;
  new.decision_note := '';
  new.quote         := public.compute_quote(new.options);
  return new;
end $$;

create trigger submissions_before_insert before insert on public.submissions
  for each row execute function public.submissions_before_insert();

create or replace function public.submissions_after_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.log_event(new.id, null, 'created', 'تم استلام طلب النشر');
  return new;
end $$;

create trigger submissions_after_insert after insert on public.submissions
  for each row execute function public.submissions_after_insert();

create or replace function public.status_label(s text)
returns text language sql immutable as $$
  select case s
    when 'submitted'     then 'مُستلَم'
    when 'under_review'  then 'قيد الدراسة'
    when 'rejected'      then 'مرفوض'
    when 'in_production' then 'مقبول وقيد الإنجاز'
    when 'completed'     then 'مكتمل'
    when 'cancelled'     then 'ملغى'
    else s end
$$;

-- Staff decision: study, accept, reject, cancel, reopen.
create or replace function public.set_submission_status(
  p_id uuid, p_status text, p_note text default null, p_final_price numeric default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.submissions;
  allowed text[];
begin
  if not (public.is_owner() or 'reviewer' = any(public.my_roles())) then
    raise exception 'not allowed';
  end if;
  select * into s from public.submissions where id = p_id for update;
  if not found then raise exception 'not found'; end if;

  allowed := case s.status
    when 'submitted'     then array['under_review','rejected','in_production']
    when 'under_review'  then array['submitted','rejected','in_production']
    when 'rejected'      then array['under_review']
    when 'cancelled'     then array['under_review']
    when 'in_production' then array['cancelled']
    when 'completed'     then array[]::text[]
  end;
  if not (p_status = any(allowed)) then
    raise exception 'invalid transition % -> %', s.status, p_status;
  end if;
  if p_status = 'cancelled' and not public.is_owner() then raise exception 'not allowed'; end if;
  if p_final_price is not null and not public.is_owner() then raise exception 'only the owner sets the price'; end if;

  update public.submissions
     set status        = p_status,
         decision_note = coalesce(p_note, decision_note),
         final_price   = case
                           when p_final_price is not null then p_final_price
                           when p_status = 'in_production' and final_price is null then (quote ->> 'total')::numeric
                           else final_price end
   where id = p_id;

  if p_status = 'in_production'
     and not exists (select 1 from public.production_stages where submission_id = p_id) then
    insert into public.production_stages (submission_id, position, name, description, role)
    select p_id, row_number() over (order by position), name, description, role
      from public.stage_templates where active
     order by position;
  end if;

  perform public.log_event(p_id, null, 'status',
    'حالة الطلب: ' || public.status_label(p_status)
    || case when coalesce(p_note, '') <> '' then ' — ' || p_note else '' end);
end $$;

create or replace function public.cancel_submission(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.submissions set status = 'cancelled'
   where id = p_id and author_id = auth.uid() and status in ('submitted','under_review');
  if not found then raise exception 'not allowed'; end if;
  perform public.log_event(p_id, null, 'status', 'ألغى الكاتب الطلب');
end $$;

create or replace function public.stage_status_label(s text)
returns text language sql immutable as $$
  select case s
    when 'pending'           then 'لم تبدأ'
    when 'in_progress'       then 'جارية'
    when 'changes_requested' then 'تعديلات مطلوبة'
    when 'done'              then 'مكتملة'
    else s end
$$;

-- Move one production stage. Staff act on stages of their role (owner on all);
-- the author approves or asks for changes on stages whose role is 'author'.
create or replace function public.update_stage(p_stage uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  st   public.production_stages;
  sub  public.submissions;
  nxt  public.production_stages;
begin
  if p_status not in ('pending','in_progress','changes_requested','done') then
    raise exception 'invalid status';
  end if;
  select * into st from public.production_stages where id = p_stage for update;
  if not found then raise exception 'not found'; end if;
  select * into sub from public.submissions where id = st.submission_id for update;
  if sub.status not in ('in_production','completed') then raise exception 'submission not in production'; end if;

  if st.role = 'author' then
    if not (public.is_owner()
            or (sub.author_id = auth.uid()
                and p_status in ('done','changes_requested')
                and st.status in ('in_progress','changes_requested'))) then
      raise exception 'not allowed';
    end if;
  elsif not public.can_act_as(st.role) then
    raise exception 'not allowed';
  end if;

  update public.production_stages
     set status       = p_status,
         note         = coalesce(p_note, note),
         started_at   = case when p_status <> 'pending' then coalesce(started_at, now()) else started_at end,
         completed_at = case when p_status = 'done' then now() else null end,
         updated_at   = now(),
         updated_by   = auth.uid()
   where id = p_stage;

  perform public.log_event(st.submission_id, st.id, 'stage',
    st.name || ': ' || public.stage_status_label(p_status)
    || case when coalesce(p_note, '') <> '' then ' — ' || p_note else '' end);

  if p_status = 'done' then
    -- The next stage waits on the author: open it for them right away.
    select * into nxt from public.production_stages
     where submission_id = st.submission_id and position > st.position
     order by position limit 1;
    if found and nxt.role = 'author' and nxt.status = 'pending' then
      update public.production_stages
         set status = 'in_progress', started_at = now(), updated_at = now()
       where id = nxt.id;
      perform public.log_event(st.submission_id, nxt.id, 'stage', nxt.name || ': بانتظار موافقتك');
    end if;
  end if;

  if not exists (select 1 from public.production_stages
                  where submission_id = st.submission_id and status <> 'done') then
    if sub.status <> 'completed' then
      update public.submissions set status = 'completed' where id = sub.id;
      perform public.log_event(sub.id, null, 'status', 'اكتملت كل المراحل، مبروك.');
    end if;
  elsif sub.status = 'completed' then
    update public.submissions set status = 'in_production' where id = sub.id;
  end if;
end $$;

-- Messages: fill in sender details; authors can never post internal notes.
create or replace function public.messages_before_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.sender_id   := auth.uid();
  new.sender_name := public.my_name();
  new.from_staff  := public.is_staff();
  if not new.from_staff then new.internal := false; end if;
  new.created_at  := now();
  return new;
end $$;

create trigger messages_before_insert before insert on public.messages
  for each row execute function public.messages_before_insert();

-- Files: log an event when an upload is confirmed.
create or replace function public.files_after_ready()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status = 'ready' and old.status <> 'ready' then
    insert into public.events (submission_id, stage_id, actor_id, actor_name, kind, message, visible_to_author)
    values (new.submission_id, new.stage_id, new.uploaded_by, new.uploader_name, 'file',
            'رُفع ملف: ' || new.filename, new.visible_to_author);
  end if;
  return new;
end $$;

create trigger files_after_ready after update on public.files
  for each row execute function public.files_after_ready();

-- Called by the `files` Edge Function with the user's own token.
create or replace function public.authorize_upload(p_submission uuid, p_stage uuid, p_kind text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s  public.submissions;
  st public.production_stages;
begin
  select * into s from public.submissions where id = p_submission;
  if not found or auth.uid() is null then return false; end if;

  if p_kind = 'manuscript' then
    return (s.author_id = auth.uid() and s.status in ('submitted','under_review'))
        or public.is_owner() or 'reviewer' = any(public.my_roles());
  elsif p_kind = 'author' then
    return s.author_id = auth.uid() and s.status in ('in_production','completed');
  elsif p_kind = 'stage' then
    select * into st from public.production_stages where id = p_stage and submission_id = p_submission;
    if not found then return false; end if;
    return st.role <> 'author' and public.can_act_as(st.role);
  end if;
  return false;
end $$;

-- Owner: give or remove staff roles by email.
create or replace function public.set_user_roles(p_email text, p_roles text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if not public.is_owner() then raise exception 'not allowed'; end if;
  select id into v_id from public.profiles where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'no account with this email'; end if;
  if v_id = auth.uid() and not ('owner' = any(p_roles)) then
    raise exception 'you cannot remove your own owner role';
  end if;
  update public.profiles set roles = coalesce(p_roles, '{}') where id = v_id;
end $$;

-- ============================================================================
--  Privileges: revoke Supabase's broad defaults, then grant only what is used
-- ============================================================================
revoke all on public.profiles, public.settings, public.books, public.stage_templates,
              public.submissions, public.production_stages, public.events,
              public.messages, public.files
  from anon, authenticated;

grant select on public.settings, public.books, public.stage_templates to anon, authenticated;
grant insert, update, delete on public.settings, public.books, public.stage_templates to authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

grant select on public.submissions to authenticated;
grant insert (title, genre, synopsis, author_bio, options) on public.submissions to authenticated;

grant select on public.production_stages, public.events, public.files to authenticated;

grant select on public.messages to authenticated;
grant insert (submission_id, body, internal) on public.messages to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.quote(jsonb), public.compute_quote(jsonb), public.my_roles(), public.is_owner(), public.is_staff(), public.can_act_as(text)
  to anon, authenticated;
grant execute on function
  public.set_submission_status(uuid, text, text, numeric),
  public.cancel_submission(uuid),
  public.update_stage(uuid, text, text),
  public.authorize_upload(uuid, uuid, text),
  public.set_user_roles(text, text[]),
  public.is_submission_author(uuid)
  to authenticated;

-- ============================================================================
--  Row Level Security
-- ============================================================================
alter table public.profiles          enable row level security;
alter table public.settings          enable row level security;
alter table public.books             enable row level security;
alter table public.stage_templates   enable row level security;
alter table public.submissions       enable row level security;
alter table public.production_stages enable row level security;
alter table public.events            enable row level security;
alter table public.messages          enable row level security;
alter table public.files             enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy settings_read  on public.settings for select to anon, authenticated using (true);
create policy settings_write on public.settings for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

create policy books_read  on public.books for select to anon, authenticated
  using (is_published or public.is_owner());
create policy books_write on public.books for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

create policy stage_templates_read  on public.stage_templates for select to anon, authenticated using (true);
create policy stage_templates_write on public.stage_templates for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

create policy submissions_select on public.submissions for select to authenticated
  using (author_id = auth.uid() or public.is_staff());
create policy submissions_insert on public.submissions for insert to authenticated
  with check (author_id = auth.uid());

create policy stages_select on public.production_stages for select to authenticated
  using (public.is_staff() or public.is_submission_author(submission_id));

create policy events_select on public.events for select to authenticated
  using (public.is_staff() or (visible_to_author and public.is_submission_author(submission_id)));

create policy messages_select on public.messages for select to authenticated
  using (public.is_staff() or (not internal and public.is_submission_author(submission_id)));
create policy messages_insert on public.messages for insert to authenticated
  with check (public.is_staff() or (not internal and public.is_submission_author(submission_id)));

create policy files_select on public.files for select to authenticated
  using (public.is_staff()
         or (status = 'ready' and visible_to_author and public.is_submission_author(submission_id)));

-- ============================================================================
--  Covers: public Supabase Storage bucket (small images); owner uploads
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy covers_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and public.is_owner());
create policy covers_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'covers' and public.is_owner());
create policy covers_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and public.is_owner());

-- ============================================================================
--  Realtime: authors see stage changes the moment staff make them
-- ============================================================================
alter publication supabase_realtime
  add table public.submissions, public.production_stages, public.events, public.messages, public.files;

-- ===== supabase/migrations/20261214000002_defaults.sql
-- Default pricing and production stages. These are placeholders: the owner
-- edits every number and stage from the staff dashboard (no SQL needed).

insert into public.settings (key, value) values ('pricing', $json$
{
  "currency": "دج",
  "min_pages": 16,
  "max_pages": 1500,
  "min_copies": 50,
  "max_copies": 5000,
  "sizes": [
    { "id": "a5",    "name": "A5 (14.8 × 21 سم)", "page_cost": 1.6 },
    { "id": "b5",    "name": "B5 (17 × 24 سم)",   "page_cost": 2.2 },
    { "id": "small", "name": "جيب (12 × 18 سم)",  "page_cost": 1.3 }
  ],
  "papers": [
    { "id": "white70", "name": "ورق أبيض 70 غ",  "factor": 1 },
    { "id": "cream80", "name": "ورق كريمي 80 غ", "factor": 1.25 }
  ],
  "interior": [
    { "id": "bw",    "name": "أبيض وأسود", "factor": 1 },
    { "id": "color", "name": "ملوّن",      "factor": 3.5 }
  ],
  "covers": [
    { "id": "soft",     "name": "غلاف عادي",                  "cost": 45 },
    { "id": "soft_lam", "name": "غلاف مقوّى بالسلوفان",        "cost": 70 },
    { "id": "flaps",    "name": "غلاف بأجنحة (ريفلي)",          "cost": 95 },
    { "id": "hard",     "name": "تجليد فاخر (غلاف صلب)",       "cost": 260 }
  ],
  "services": [
    { "id": "isbn",         "name": "ردمك والإيداع القانوني",     "fixed": 2500, "per_page": 0,  "required": true },
    { "id": "proofreading", "name": "التدقيق اللغوي",            "fixed": 0,    "per_page": 35, "default": true },
    { "id": "layout",       "name": "الإخراج والتنسيق الداخلي",   "fixed": 3000, "per_page": 10, "default": true },
    { "id": "cover_design", "name": "تصميم الغلاف",              "fixed": 7000, "per_page": 0,  "default": true },
    { "id": "promotion",    "name": "حملة ترويج على مواقع التواصل", "fixed": 6000, "per_page": 0 }
  ],
  "discounts": [
    { "from": 300,  "percent": 5 },
    { "from": 500,  "percent": 8 },
    { "from": 1000, "percent": 12 }
  ],
  "publisher_margin_percent": 15,
  "note": "الأسعار تقديرية، ويُثبَّت السعر النهائي في العقد بعد دراسة المخطوط."
}
$json$::jsonb)
on conflict (key) do nothing;

insert into public.settings (key, value) values ('site', $json$
{
  "submissions_open": true,
  "accepted_formats": ".doc, .docx, .pdf, .odt",
  "max_file_mb": 50
}
$json$::jsonb)
on conflict (key) do nothing;

insert into public.stage_templates (position, name, description, role) values
  (1, 'العقد والدفع',              'توقيع عقد النشر وتسديد الدفعة الأولى.',                  'owner'),
  (2, 'التدقيق اللغوي',            'مراجعة النص لغويًا ونحويًا وإملائيًا.',                  'proofreader'),
  (3, 'الإخراج والتنسيق الداخلي',  'تنسيق الصفحات والخطوط والهوامش وفق مقاس الكتاب.',      'formatter'),
  (4, 'تصميم الغلاف',              'تصميم الغلاف الأمامي والخلفي والكعب.',                  'designer'),
  (5, 'موافقة الكاتب على البروفة', 'يراجع الكاتب النسخة النهائية والغلاف ويوافق أو يطلب تعديلًا.', 'author'),
  (6, 'ردمك والإيداع القانوني',    'استخراج الرقم الدولي المعياري وإيداع الكتاب.',           'owner'),
  (7, 'الطباعة',                   'إرسال الكتاب إلى المطبعة ومتابعة الجودة.',               'owner'),
  (8, 'التسليم',                   'تسليم النسخ للكاتب وإدراج الكتاب في الكتالوج.',          'owner');

-- ===== supabase/migrations/20261214000003_service_role_grants.sql
-- The `files` Edge Function writes file rows as service_role. Newer Supabase
-- projects no longer grant new tables to it automatically, so grant explicitly.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- ===== supabase/migrations/20261214000004_quote_after_acceptance.sql
-- Cost comes after acceptance, not with the manuscript.
--
--   submitted / under_review  →  accepted        (staff: owner or reviewer)
--   accepted: the author picks the print specs and sees the price (choose_options)
--   accepted  →  in_production                   (owner, once the author has chosen)

alter table public.submissions drop constraint if exists submissions_status_check;
alter table public.submissions add constraint submissions_status_check
  check (status in ('submitted','under_review','accepted','rejected','in_production','completed','cancelled'));

-- A new request carries no specs and no price.
create or replace function public.submissions_before_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.author_id is distinct from auth.uid() then raise exception 'not allowed'; end if;
  new.status        := 'submitted';
  new.final_price   := null;
  new.decision_note := '';
  new.options       := '{}'::jsonb;
  new.quote         := null;
  return new;
end $$;

create or replace function public.status_label(s text)
returns text language sql immutable as $$
  select case s
    when 'submitted'     then 'مُستلَم'
    when 'under_review'  then 'قيد الدراسة'
    when 'accepted'      then 'مقبول، بانتظار اختيار مواصفات الطبعة'
    when 'rejected'      then 'مرفوض'
    when 'in_production' then 'قيد الإنجاز'
    when 'completed'     then 'مكتمل'
    when 'cancelled'     then 'ملغى'
    else s end
$$;

create or replace function public.set_submission_status(
  p_id uuid, p_status text, p_note text default null, p_final_price numeric default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.submissions;
  allowed text[];
begin
  if not (public.is_owner() or 'reviewer' = any(public.my_roles())) then
    raise exception 'not allowed';
  end if;
  select * into s from public.submissions where id = p_id for update;
  if not found then raise exception 'not found'; end if;

  allowed := case s.status
    when 'submitted'     then array['under_review','rejected','accepted']
    when 'under_review'  then array['submitted','rejected','accepted']
    when 'accepted'      then array['in_production','rejected','cancelled']
    when 'rejected'      then array['under_review']
    when 'cancelled'     then array['under_review']
    when 'in_production' then array['cancelled']
    when 'completed'     then array[]::text[]
  end;
  if not (p_status = any(allowed)) then
    raise exception 'invalid transition % -> %', s.status, p_status;
  end if;
  -- Starting production, setting the price and cancelling are the owner's calls.
  if p_status in ('in_production','cancelled') and not public.is_owner() then raise exception 'not allowed'; end if;
  if p_final_price is not null and not public.is_owner() then raise exception 'only the owner sets the price'; end if;
  if p_status = 'in_production' and s.quote is null and p_final_price is null then
    raise exception 'author has not chosen the specs yet';
  end if;

  update public.submissions
     set status        = p_status,
         decision_note = coalesce(p_note, decision_note),
         final_price   = case
                           when p_final_price is not null then p_final_price
                           when p_status = 'in_production' and final_price is null then (quote ->> 'total')::numeric
                           else final_price end
   where id = p_id;

  if p_status = 'in_production'
     and not exists (select 1 from public.production_stages where submission_id = p_id) then
    insert into public.production_stages (submission_id, position, name, description, role)
    select p_id, row_number() over (order by position), name, description, role
      from public.stage_templates where active
     order by position;
  end if;

  perform public.log_event(p_id, null, 'status',
    'حالة الطلب: ' || public.status_label(p_status)
    || case when coalesce(p_note, '') <> '' then ' — ' || p_note else '' end);
end $$;

-- The author picks print specs after acceptance; the database prices them.
create or replace function public.choose_options(p_id uuid, p_options jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q jsonb;
begin
  if not exists (select 1 from public.submissions
                  where id = p_id and author_id = auth.uid() and status = 'accepted') then
    raise exception 'not allowed';
  end if;
  q := public.compute_quote(p_options);
  update public.submissions set options = p_options, quote = q where id = p_id;
  perform public.log_event(p_id, null, 'quote',
    'اختار الكاتب مواصفات الطبعة: ' || (q ->> 'copies') || ' نسخة، التكلفة التقديرية '
    || replace(to_char((q ->> 'total')::numeric, 'FM999G999G999'), ',', ' ') || ' ' || (q ->> 'currency'));
  return q;
end $$;

create or replace function public.cancel_submission(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.submissions set status = 'cancelled'
   where id = p_id and author_id = auth.uid() and status in ('submitted','under_review','accepted');
  if not found then raise exception 'not allowed'; end if;
  perform public.log_event(p_id, null, 'status', 'ألغى الكاتب الطلب');
end $$;

revoke execute on function public.choose_options(uuid, jsonb) from public, anon;
grant execute on function public.choose_options(uuid, jsonb) to authenticated;

