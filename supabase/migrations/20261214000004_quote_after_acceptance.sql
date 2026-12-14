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
