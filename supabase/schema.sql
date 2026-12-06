-- Intellect School · Тренажёры — база данных в Supabase.
--
-- Все данные сайта лежат в одной таблице docs: «коллекция + id + данные (JSON)».
--   users        — профиль: имя, роль, логин, классы, аватар (id = id пользователя)
--   classes      — классы учителя (код для вступления, название)
--   assignments  — задания классу
--   tests        — контрольные
--   testResults  — результаты контрольных
--   u            — личные данные: прогресс, цель дня, настройки тренажёров (id = «<user>:<ключ>»)
--
-- Права (Row Level Security):
--   • читать можно общие записи (shared) и свои; личные настройки тренажёров видит только владелец;
--   • писать и удалять можно только свои записи;
--   • учитель может удалить результаты своих контрольных и задания своих классов.
-- Скрипт можно запускать повторно.

create table if not exists public.docs (
  col text not null check (col in ('users', 'classes', 'assignments', 'tests', 'testResults', 'u')),
  id text not null,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shared boolean not null default true,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (col, id),
  check (col <> 'users' or id = owner::text),
  check (col <> 'u' or id like owner::text || ':%')
);

create index if not exists docs_owner_idx on public.docs (owner);

create or replace function public.docs_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before update on public.docs for each row execute function public.docs_touch();

alter table public.docs enable row level security;

revoke all on public.docs from anon;
grant select, insert, update, delete on public.docs to authenticated;

drop policy if exists docs_select on public.docs;
create policy docs_select on public.docs for select to authenticated
  using (shared or owner = (select auth.uid()));

drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated
  with check (owner = (select auth.uid()));

drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated
  using (
    owner = (select auth.uid())
    or (col = 'testResults' and exists (
      select 1 from public.docs t
      where t.col = 'tests' and t.id = docs.data ->> 'testId' and t.owner = (select auth.uid())))
    or (col in ('assignments', 'tests') and exists (
      select 1 from public.docs c
      where c.col = 'classes' and c.id = docs.data ->> 'classId' and c.owner = (select auth.uid())))
  );

-- Проверить код класса ещё до регистрации (ученик вводит код в форме).
create or replace function public.class_by_code(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', id, 'name', data ->> 'name')
  from public.docs
  where col = 'classes' and data ->> 'code' = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'))
  limit 1
$$;
revoke all on function public.class_by_code(text) from public;
grant execute on function public.class_by_code(text) to anon, authenticated;

-- Удалить свой аккаунт (вместе с ним удаляются все его записи).
create or replace function public.delete_me() returns void
language sql security definer set search_path = public, auth as $$
  delete from auth.users where id = auth.uid()
$$;
revoke all on function public.delete_me() from public, anon;
grant execute on function public.delete_me() to authenticated;
