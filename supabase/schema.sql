-- Mi Quincena: una fila JSONB por usuario, protegida por Row Level Security.
-- Ejecuta este archivo en Supabase > SQL Editor (es idempotente en lo posible).

create table if not exists public.user_budget (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- El documento debe ser un objeto JSON razonablemente pequeño (la app limita respaldos a 5 MB).
alter table public.user_budget drop constraint if exists user_budget_data_is_object;
alter table public.user_budget add constraint user_budget_data_is_object check (jsonb_typeof(data) = 'object');
alter table public.user_budget drop constraint if exists user_budget_data_size;
alter table public.user_budget add constraint user_budget_data_size check (pg_column_size(data) <= 5 * 1024 * 1024);

alter table public.user_budget enable row level security;

drop policy if exists "Users read their own budget" on public.user_budget;
create policy "Users read their own budget"
  on public.user_budget for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users create their own budget" on public.user_budget;
create policy "Users create their own budget"
  on public.user_budget for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update their own budget" on public.user_budget;
create policy "Users update their own budget"
  on public.user_budget for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Privilegios mínimos: sin DELETE/TRUNCATE ni acceso anónimo.
revoke all on public.user_budget from anon, authenticated, public;
grant select, insert, update on public.user_budget to authenticated;

-- El servidor fija updated_at; el cliente no puede manipular la marca de tiempo.
create or replace function public.touch_user_budget_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_budget_updated_at on public.user_budget;
create trigger trg_user_budget_updated_at
  before insert or update on public.user_budget
  for each row execute function public.touch_user_budget_updated_at();

-- Permite que otra sesión/dispositivo reciba cambios en tiempo real.
do $$
begin
  execute 'alter publication supabase_realtime add table public.user_budget';
exception
  when duplicate_object then null;
end
$$;
