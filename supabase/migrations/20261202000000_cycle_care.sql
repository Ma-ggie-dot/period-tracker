create table if not exists public.cycle_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null
);

create table if not exists public.periods (
  user_id uuid not null references auth.users (id) on delete cascade,
  start_date date not null,
  end_date date,
  primary key (user_id, start_date),
  check (end_date is null or end_date >= start_date)
);

create table if not exists public.daily_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  payload jsonb not null,
  primary key (user_id, log_date)
);

alter table public.cycle_settings enable row level security;
alter table public.periods enable row level security;
alter table public.daily_logs enable row level security;

drop policy if exists "Users manage their own cycle settings" on public.cycle_settings;
create policy "Users manage their own cycle settings"
  on public.cycle_settings for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own periods" on public.periods;
create policy "Users manage their own periods"
  on public.periods for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own daily logs" on public.daily_logs;
create policy "Users manage their own daily logs"
  on public.daily_logs for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.cycle_settings to authenticated;
grant select, insert, update, delete on public.periods to authenticated;
grant select, insert, update, delete on public.daily_logs to authenticated;

create or replace function public.start_period(p_start_date date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Sign in is required.';
  end if;

  update public.periods
  set end_date = p_start_date - 1
  where user_id = current_user_id
    and start_date = (
      select start_date
      from public.periods
      where user_id = current_user_id
        and end_date is null
        and start_date < p_start_date
      order by start_date desc
      limit 1
    );

  insert into public.periods (user_id, start_date, end_date)
  values (current_user_id, p_start_date, null)
  on conflict (user_id, start_date) do update set end_date = null;
end;
$$;

create or replace function public.end_period(p_end_date date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  period_start date;
begin
  if current_user_id is null then
    raise exception 'Sign in is required.';
  end if;

  select start_date into period_start
  from public.periods
  where user_id = current_user_id
    and end_date is null
    and start_date <= p_end_date
  order by start_date desc
  limit 1;

  if period_start is null then
    raise exception 'There is no open period to end.';
  end if;

  update public.periods
  set end_date = p_end_date
  where user_id = current_user_id and start_date = period_start;
end;
$$;

create or replace function public.restore_cycle_care_data(
  p_settings jsonb,
  p_periods jsonb,
  p_logs jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Sign in is required.';
  end if;
  if jsonb_typeof(p_settings) is distinct from 'object'
    or jsonb_typeof(p_periods) is distinct from 'array'
    or jsonb_typeof(p_logs) is distinct from 'array' then
    raise exception 'The backup data has an invalid shape.';
  end if;

  delete from public.cycle_settings where user_id = current_user_id;
  delete from public.periods where user_id = current_user_id;
  delete from public.daily_logs where user_id = current_user_id;

  insert into public.cycle_settings (user_id, payload)
  values (current_user_id, p_settings);

  insert into public.periods (user_id, start_date, end_date)
  select current_user_id, (item->>'startDate')::date, nullif(item->>'endDate', '')::date
  from jsonb_array_elements(p_periods) as records(item);

  insert into public.daily_logs (user_id, log_date, payload)
  select current_user_id, (item->>'date')::date, item
  from jsonb_array_elements(p_logs) as records(item);
end;
$$;

create or replace function public.clear_cycle_care_data()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Sign in is required.';
  end if;

  delete from public.cycle_settings where user_id = current_user_id;
  delete from public.periods where user_id = current_user_id;
  delete from public.daily_logs where user_id = current_user_id;
end;
$$;

revoke all on function public.start_period(date) from public, anon;
revoke all on function public.end_period(date) from public, anon;
revoke all on function public.restore_cycle_care_data(jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.clear_cycle_care_data() from public, anon;
grant execute on function public.start_period(date) to authenticated;
grant execute on function public.end_period(date) to authenticated;
grant execute on function public.restore_cycle_care_data(jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.clear_cycle_care_data() to authenticated;
