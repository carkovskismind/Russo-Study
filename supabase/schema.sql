-- Tabla para guardar el progreso de estudio de cada usuario.
-- Pega todo este archivo en Supabase → SQL Editor → New query → Run.

create table if not exists public.progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.progress enable row level security;

-- Cada persona solo puede ver y cambiar su propio progreso.
drop policy if exists "leer mi progreso" on public.progress;
create policy "leer mi progreso" on public.progress
  for select using (auth.uid() = user_id);

drop policy if exists "crear mi progreso" on public.progress;
create policy "crear mi progreso" on public.progress
  for insert with check (auth.uid() = user_id);

drop policy if exists "actualizar mi progreso" on public.progress;
create policy "actualizar mi progreso" on public.progress
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Reportes de «Mi respuesta también es correcta» en la práctica de frases.
-- Cualquiera puede enviar uno; solo tú los ves desde el panel de Supabase
-- (Table Editor → reportes).
create table if not exists public.reportes (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  mazo text not null,
  frase_id text not null,
  paso text not null,
  respuesta text not null,
  esperada text,
  created_at timestamptz not null default now()
);

-- Reportes de falla (botón «Reportar falla» de la beta): columnas nuevas.
alter table public.reportes add column if not exists tipo text not null default 'respuesta';
alter table public.reportes add column if not exists pantalla text;
alter table public.reportes add column if not exists version text;
alter table public.reportes add column if not exists descripcion text;
alter table public.reportes add column if not exists entorno jsonb;
alter table public.reportes alter column mazo drop not null;
alter table public.reportes alter column frase_id drop not null;
alter table public.reportes alter column paso drop not null;
alter table public.reportes alter column respuesta drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'reportes_descripcion_max') then
    alter table public.reportes add constraint reportes_descripcion_max check (descripcion is null or char_length(descripcion) <= 2000);
  end if;
end $$;

alter table public.reportes enable row level security;

drop policy if exists "enviar reportes" on public.reportes;
create policy "enviar reportes" on public.reportes
  for insert to anon, authenticated
  with check (user_id is null or auth.uid() = user_id);

-- Progreso de PRUEBA de la versión beta (/beta/). Misma forma y mismas reglas
-- que «progress», pero aparte: lo que hagas en la beta nunca toca tu progreso real.
create table if not exists public.progress_beta (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.progress_beta enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'progress_beta' and policyname = 'leer mi progreso beta') then
    create policy "leer mi progreso beta" on public.progress_beta
      for select using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'progress_beta' and policyname = 'crear mi progreso beta') then
    create policy "crear mi progreso beta" on public.progress_beta
      for insert with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'progress_beta' and policyname = 'actualizar mi progreso beta') then
    create policy "actualizar mi progreso beta" on public.progress_beta
      for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

-- 4.2.4 · Recordatorio diario del APK (solo beta). Cada aparato que activa el
-- recordatorio guarda aquí una clave al azar. A la hora del aviso, el APK pregunta
-- con esa clave si la cuenta ya practicó ese día (en cualquier aparato) y solo
-- avisa si no. La función responde únicamente sí o no; no deja ver el progreso.
create table if not exists public.avisos_beta (
  clave uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  creado timestamptz not null default now()
);

alter table public.avisos_beta enable row level security;

drop policy if exists "ver mis avisos beta" on public.avisos_beta;
create policy "ver mis avisos beta" on public.avisos_beta
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "crear mis avisos beta" on public.avisos_beta;
create policy "crear mis avisos beta" on public.avisos_beta
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "borrar mis avisos beta" on public.avisos_beta;
create policy "borrar mis avisos beta" on public.avisos_beta
  for delete to authenticated using (auth.uid() = user_id);

-- p_dia es la fecha local del aparato, como la guarda la app: 'AAAA-MM-DD'.
create or replace function public.practico_hoy_beta(p_clave uuid, p_dia text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select coalesce((pb.data -> 'days' ->> p_dia)::int, 0) > 0
    from public.avisos_beta a
    join public.progress_beta pb on pb.user_id = a.user_id
    where a.clave = p_clave
  ), false);
$$;

revoke all on function public.practico_hoy_beta(uuid, text) from public;
grant execute on function public.practico_hoy_beta(uuid, text) to anon, authenticated;
