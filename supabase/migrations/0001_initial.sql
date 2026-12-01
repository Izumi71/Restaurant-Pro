-- ============================================================================
-- SISTEMA INTEGRAL DE GESTIÓN DE RESTAURANTES
-- Migración inicial corregida para Supabase PostgreSQL.
--
-- Ejecutar completa en Supabase > SQL Editor.
-- Esta migración no elimina tablas ni datos existentes.
-- Incluye orden correcto de dependencias, triggers/policies idempotentes,
-- RLS reforzado y correcciones de la cola de turnos.
-- ============================================================================
begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
do $$ begin
  create type app_role as enum ('admin', 'supervisor', 'waiter', 'cook', 'cashier');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Funciones auxiliares (security definer para evitar recursión RLS)
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

-- ---------------------------------------------------------------------------
-- Usuarios, roles y permisos
-- ---------------------------------------------------------------------------
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name app_role not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  avatar_url text,
  phone text,
  role app_role not null default 'waiter',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Estas funciones se crean después de profiles porque dependen de esa tabla.
create or replace function public.current_role()
returns public.app_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.active = true
  limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.active = true
      and p.role in ('admin', 'supervisor')
  );
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- Un usuario no administrador no puede escalar su propio rol ni activarse a sí mismo.
create or replace function public.guard_profile_changes()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null
     and public.current_role() not in ('admin', 'supervisor')
     and (new.role is distinct from old.role or new.active is distinct from old.active) then
    raise exception 'No tienes permiso para cambiar el rol o el estado de una cuenta';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_changes();

create or replace function public.guard_profile_insert()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null
     and public.current_role() not in ('admin', 'supervisor')
     and (new.role <> 'waiter' or new.active is distinct from true) then
    raise exception 'Solo un administrador puede crear cuentas con otro rol';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_insert_guard on public.profiles;
create trigger profiles_insert_guard before insert on public.profiles for each row execute function public.guard_profile_insert();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    'waiter'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Carta
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  image_url text,
  icon text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists categories_touch on public.categories;
create trigger categories_touch before update on public.categories for each row execute function public.touch_updated_at();

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  description text,
  price numeric(12,2) not null check (price >= 0),
  image_url text,
  available boolean not null default true,
  prep_minutes integer not null default 10 check (prep_minutes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create index if not exists products_category_idx on public.products(category_id);
create index if not exists products_name_idx on public.products(lower(name));

-- ---------------------------------------------------------------------------
-- Mesas y clientes
-- ---------------------------------------------------------------------------
create table if not exists public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique check (number > 0),
  capacity integer not null check (capacity > 0),
  location text not null,
  status text not null default 'available' check (status in ('available','occupied','reserved','cleaning')),
  waiter_id uuid references public.profiles(id) on delete set null,
  current_order_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists tables_touch on public.restaurant_tables;
create trigger tables_touch before update on public.restaurant_tables for each row execute function public.touch_updated_at();

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  document text,
  phone text,
  email text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists customers_touch on public.customers;
create trigger customers_touch before update on public.customers for each row execute function public.touch_updated_at();
create index if not exists customers_search_idx on public.customers(lower(first_name), lower(last_name));

-- ---------------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number bigint generated by default as identity unique,
  customer_id uuid references public.customers(id) on delete set null,
  table_id uuid references public.restaurant_tables(id) on delete set null,
  waiter_id uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','confirmed','preparing','ready','delivered','cancelled')),
  notes text,
  subtotal numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  bill_requested boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();
create index if not exists orders_created_idx on public.orders(created_at desc);
create index if not exists orders_status_idx on public.orders(status);
create index if not exists orders_table_idx on public.orders(table_id);
create index if not exists orders_waiter_idx on public.orders(waiter_id);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'tables_current_order_fk'
      and conrelid = 'public.restaurant_tables'::regclass
  ) then
    alter table public.restaurant_tables
      add constraint tables_current_order_fk
      foreign key (current_order_id)
      references public.orders(id)
      on delete set null;
  end if;
end;
$$;

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists order_items_order_idx on public.order_items(order_id);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_history_order_idx on public.order_status_history(order_id, created_at);

-- ---------------------------------------------------------------------------
-- Reservas
-- ---------------------------------------------------------------------------
create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  people integer not null check (people > 0),
  reserved_at timestamptz not null,
  table_id uuid references public.restaurant_tables(id) on delete set null,
  notes text,
  status text not null default 'pending' check (status in ('pending','confirmed','in_progress','finished','cancelled')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists reservations_touch on public.reservations;
create trigger reservations_touch before update on public.reservations for each row execute function public.touch_updated_at();
create index if not exists reservations_date_idx on public.reservations(reserved_at);
create index if not exists reservations_status_idx on public.reservations(status);

-- ---------------------------------------------------------------------------
-- Caja y pagos
-- ---------------------------------------------------------------------------
create table if not exists public.cash_registers (
  id uuid primary key default gen_random_uuid(),
  opened_by uuid not null references public.profiles(id) on delete restrict,
  opened_at timestamptz not null default now(),
  initial_amount numeric(12,2) not null default 0 check (initial_amount >= 0),
  closed_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz,
  expected_amount numeric(12,2),
  actual_amount numeric(12,2),
  difference numeric(12,2),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists cash_registers_touch on public.cash_registers;
create trigger cash_registers_touch before update on public.cash_registers for each row execute function public.touch_updated_at();
create unique index if not exists one_open_cash_register_idx on public.cash_registers(opened_by) where status = 'open';

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  cash_register_id uuid not null references public.cash_registers(id) on delete cascade,
  type text not null check (type in ('income','expense')),
  amount numeric(12,2) not null check (amount > 0),
  concept text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists cash_movements_register_idx on public.cash_movements(cash_register_id);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash','card','transfer','wallet')),
  status text not null default 'completed' check (status in ('pending','completed','refunded')),
  cash_register_id uuid references public.cash_registers(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists payments_touch on public.payments;
create trigger payments_touch before update on public.payments for each row execute function public.touch_updated_at();
create index if not exists payments_order_idx on public.payments(order_id);
create index if not exists payments_created_idx on public.payments(created_at desc);

-- ---------------------------------------------------------------------------
-- Mensajería
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  name text,
  is_group boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members(user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) > 0),
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_idx on public.messages(conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- Colas y turnos
-- ---------------------------------------------------------------------------
create table if not exists public.queue_counters (
  id uuid primary key default gen_random_uuid(),
  service text not null unique,
  prefix text not null default 'T',
  current_number integer not null default 0,
  reset_date date not null default current_date,
  updated_at timestamptz not null default now()
);

create table if not exists public.queue_turns (
  id uuid primary key default gen_random_uuid(),
  turn_number integer not null,
  day date not null default current_date,
  service text not null default 'mesa',
  customer_name text,
  people integer not null default 1 check (people > 0),
  status text not null default 'waiting' check (status in ('waiting','called','attending','attended','cancelled','absent')),
  table_id uuid references public.restaurant_tables(id) on delete set null,
  called_at timestamptz,
  attended_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (service, turn_number, day)
);
drop trigger if exists queue_turns_touch on public.queue_turns;
create trigger queue_turns_touch before update on public.queue_turns for each row execute function public.touch_updated_at();
create index if not exists queue_turns_status_idx on public.queue_turns(service, status, created_at);

-- ---------------------------------------------------------------------------
-- Notificaciones
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  type text not null default 'info',
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);

-- ===========================================================================
-- Funciones RPC para operaciones críticas
-- ===========================================================================

-- Pedidos -------------------------------------------------------------------
create or replace function public.create_order(
  p_customer_id uuid, p_table_id uuid, p_waiter_id uuid, p_notes text, p_items jsonb
) returns public.orders language plpgsql security invoker set search_path = public as $$
declare
  v_order public.orders;
  v_item jsonb;
  v_price numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_waiter uuid := coalesce(p_waiter_id, auth.uid());
  v_table_number integer;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if public.current_role() not in ('admin','supervisor','waiter') then
    raise exception 'No tienes permiso para crear pedidos';
  end if;
  if p_waiter_id is not null and p_waiter_id <> auth.uid()
     and public.current_role() not in ('admin','supervisor') then
    raise exception 'No puedes asignar pedidos a otro mesero';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido debe incluir al menos un producto';
  end if;

  select t.number into v_table_number from public.restaurant_tables t where t.id = p_table_id;

  insert into public.orders (customer_id, table_id, waiter_id, status, notes, subtotal, total)
  values (p_customer_id, p_table_id, v_waiter, 'pending', p_notes, 0, 0)
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce((v_item ->> 'quantity')::integer, 0) <= 0 then
      raise exception 'La cantidad de cada producto debe ser mayor que cero';
    end if;
    select price into v_price from public.products
    where id = (v_item ->> 'product_id')::uuid and available = true;
    if v_price is null then raise exception 'Producto no encontrado: %', v_item ->> 'product_id'; end if;
    insert into public.order_items (order_id, product_id, quantity, unit_price, notes)
    values (v_order.id, (v_item ->> 'product_id')::uuid, (v_item ->> 'quantity')::integer, v_price, v_item ->> 'notes');
    v_subtotal := v_subtotal + v_price * (v_item ->> 'quantity')::integer;
  end loop;

  update public.orders set subtotal = v_subtotal, total = v_subtotal where id = v_order.id returning * into v_order;

  insert into public.order_status_history (order_id, from_status, to_status, changed_by)
  values (v_order.id, null, 'pending', auth.uid());

  if p_table_id is not null then
    update public.restaurant_tables
      set status = 'occupied', waiter_id = v_waiter, current_order_id = v_order.id
      where id = p_table_id;
  end if;

  insert into public.notifications (user_id, title, body, type, data)
  values (null, 'Nuevo pedido', format('Pedido #%s · %s', v_order.order_number, coalesce('Mesa ' || v_table_number::text, 'Sin mesa')), 'new_order', jsonb_build_object('order_id', v_order.id));

  return v_order;
end;
$$;

create or replace function public.update_order(
  p_order_id uuid, p_notes text, p_items jsonb
) returns public.orders language plpgsql security invoker set search_path = public as $$
declare
  v_order public.orders;
  v_item jsonb;
  v_price numeric(12,2);
  v_subtotal numeric(12,2) := 0;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_order.status not in ('pending','confirmed') then
    raise exception 'El pedido ya no puede modificarse en su estado actual';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido debe incluir al menos un producto';
  end if;

  delete from public.order_items where order_id = p_order_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    if coalesce((v_item ->> 'quantity')::integer, 0) <= 0 then
      raise exception 'La cantidad de cada producto debe ser mayor que cero';
    end if;
    select price into v_price from public.products
    where id = (v_item ->> 'product_id')::uuid and available = true;
    if v_price is null then raise exception 'Producto no encontrado'; end if;
    insert into public.order_items (order_id, product_id, quantity, unit_price, notes)
    values (p_order_id, (v_item ->> 'product_id')::uuid, (v_item ->> 'quantity')::integer, v_price, v_item ->> 'notes');
    v_subtotal := v_subtotal + v_price * (v_item ->> 'quantity')::integer;
  end loop;

  update public.orders set notes = p_notes, subtotal = v_subtotal, total = v_subtotal, updated_at = now()
    where id = p_order_id returning * into v_order;
  return v_order;
end;
$$;

create or replace function public.update_order_status(
  p_order_id uuid, p_status text, p_reason text default null
) returns public.orders language plpgsql security invoker set search_path = public as $$
declare
  v_order public.orders;
  v_old text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if p_status not in ('pending','confirmed','preparing','ready','delivered','cancelled') then
    raise exception 'Estado de pedido no válido';
  end if;
  if public.current_role() not in ('admin','supervisor','cook','waiter') then
    raise exception 'No tienes permiso para cambiar el estado del pedido';
  end if;
  if public.current_role() = 'waiter' and v_order.waiter_id <> auth.uid() then
    raise exception 'No puedes modificar un pedido asignado a otro mesero';
  end if;
  v_old := v_order.status;

  update public.orders
    set status = p_status,
        completed_at = case when p_status in ('delivered','cancelled') then now() else completed_at end,
        updated_at = now()
    where id = p_order_id returning * into v_order;

  insert into public.order_status_history (order_id, from_status, to_status, reason, changed_by)
  values (p_order_id, v_old, p_status, p_reason, auth.uid());

  if p_status = 'ready' and v_order.waiter_id is not null then
    insert into public.notifications (user_id, title, body, type, data)
    values (v_order.waiter_id, 'Pedido listo', format('Tu pedido #%s está listo para entregar', v_order.order_number), 'order_ready', jsonb_build_object('order_id', v_order.id));
  end if;

  if p_status in ('delivered','cancelled') and v_order.table_id is not null then
    update public.restaurant_tables
      set status = case when p_status = 'cancelled' then 'available' else 'cleaning' end,
          current_order_id = null, waiter_id = case when p_status = 'cancelled' then null else waiter_id end
      where id = v_order.table_id;
  end if;

  return v_order;
end;
$$;

create or replace function public.request_bill(p_order_id uuid)
returns public.orders language plpgsql security invoker set search_path = public as $$
declare v_order public.orders;
begin
  update public.orders set bill_requested = true, updated_at = now() where id = p_order_id returning * into v_order;
  if not found then raise exception 'Pedido no encontrado'; end if;
  insert into public.notifications (user_id, title, body, type, data)
  values (null, 'Solicitud de cuenta', format('Mesa %s solicita la cuenta (pedido #%s)', coalesce((select number::text from public.restaurant_tables where id = v_order.table_id), '—'), v_order.order_number), 'bill_request', jsonb_build_object('order_id', v_order.id));
  return v_order;
end;
$$;

-- Reservas ------------------------------------------------------------------
create or replace function public.create_reservation(
  p_customer_id uuid, p_people integer, p_reserved_at timestamptz, p_table_id uuid, p_notes text
) returns public.reservations language plpgsql security invoker set search_path = public as $$
declare v_reservation public.reservations; v_conflict boolean;
begin
  if p_table_id is not null then
    select exists (
      select 1 from public.reservations
      where table_id = p_table_id
        and status not in ('cancelled','finished')
        and abs(extract(epoch from (reserved_at - p_reserved_at))) < 7200
    ) into v_conflict;
    if v_conflict then raise exception 'La mesa ya tiene una reserva en ese horario (margen de 2 horas)'; end if;
  end if;
  insert into public.reservations (customer_id, people, reserved_at, table_id, notes, status, created_by)
  values (p_customer_id, p_people, p_reserved_at, p_table_id, p_notes, 'confirmed', auth.uid())
  returning * into v_reservation;
  if p_table_id is not null then
    update public.restaurant_tables set status = 'reserved' where id = p_table_id and status = 'available';
  end if;
  return v_reservation;
end;
$$;

-- Colas ---------------------------------------------------------------------
create or replace function public.next_turn(
  p_service text, p_customer_name text, p_people integer
) returns public.queue_turns language plpgsql security definer set search_path = public, pg_temp as $$
declare v_number integer; v_prefix text; v_turn public.queue_turns;
begin
  if p_service not in ('mesa','barra','para_llevar') then raise exception 'Servicio no válido'; end if;
  if coalesce(p_people, 1) < 1 or coalesce(p_people, 1) > 30 then
    raise exception 'La cantidad de personas debe estar entre 1 y 30';
  end if;
  v_prefix := case p_service when 'mesa' then 'M' when 'barra' then 'B' else 'L' end;
  insert into public.queue_counters (service, prefix, current_number, reset_date)
  values (p_service, v_prefix, 1, current_date)
  on conflict (service) do update set
    current_number = case when public.queue_counters.reset_date < current_date then 1 else public.queue_counters.current_number + 1 end,
    reset_date = current_date,
    updated_at = now()
  returning current_number into v_number;

  insert into public.queue_turns (turn_number, service, customer_name, people, status, created_by)
  values (v_number, p_service, nullif(p_customer_name, ''), greatest(p_people, 1), 'waiting', auth.uid())
  returning * into v_turn;
  return v_turn;
end;
$$;


create or replace function public.call_next_turn(p_service text, p_table_id uuid default null)
returns public.queue_turns language plpgsql security invoker set search_path = public as $$
declare v_turn public.queue_turns;
begin
  select * into v_turn from public.queue_turns
    where service = p_service and status = 'waiting'
    order by created_at asc limit 1 for update skip locked;
  if not found then raise exception 'No hay turnos en espera para este servicio'; end if;
  update public.queue_turns
    set status = 'called', called_at = now(), table_id = p_table_id, updated_at = now()
    where id = v_turn.id returning * into v_turn;
  insert into public.notifications (user_id, title, body, type, data)
  values (null, 'Turno llamado', format('Turno %s%s · pase a %s', (select prefix from public.queue_counters where service = p_service), lpad(v_turn.turn_number::text, 3, '0'), coalesce((select number::text from public.restaurant_tables where id = p_table_id), 'mostrador')), 'turn_called', jsonb_build_object('turn_id', v_turn.id));
  return v_turn;
end;
$$;

-- Caja y pagos --------------------------------------------------------------
create or replace function public.open_cash_register(p_initial_amount numeric)
returns public.cash_registers language plpgsql security invoker set search_path = public as $$
declare v_register public.cash_registers;
begin
  if exists (select 1 from public.cash_registers where opened_by = auth.uid() and status = 'open') then
    raise exception 'Ya tienes una caja abierta';
  end if;
  insert into public.cash_registers (opened_by, initial_amount, status)
  values (auth.uid(), p_initial_amount, 'open') returning * into v_register;
  return v_register;
end;
$$;

create or replace function public.register_payment(
  p_order_id uuid, p_amount numeric, p_method text, p_cash_register_id uuid default null
) returns public.payments language plpgsql security invoker set search_path = public as $$
declare v_order public.orders; v_paid numeric; v_register uuid; v_payment public.payments;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_order.status = 'cancelled' then raise exception 'No se puede cobrar un pedido cancelado'; end if;

  select coalesce(sum(amount), 0) into v_paid from public.payments where order_id = p_order_id and status = 'completed';
  if v_paid + p_amount > v_order.total + 0.01 then
    raise exception 'El importe supera el total pendiente del pedido';
  end if;

  if p_cash_register_id is null then
    select id into v_register from public.cash_registers where opened_by = auth.uid() and status = 'open' limit 1;
  else
    v_register := p_cash_register_id;
  end if;

  insert into public.payments (order_id, amount, method, status, cash_register_id, created_by)
  values (p_order_id, p_amount, p_method, 'completed', v_register, auth.uid())
  returning * into v_payment;

  insert into public.notifications (user_id, title, body, type, data)
  values (null, 'Pago registrado', format('Pedido #%s · %s', v_order.order_number, p_amount), 'payment', jsonb_build_object('order_id', v_order.id));
  return v_payment;
end;
$$;

create or replace function public.close_cash_register(
  p_cash_register_id uuid, p_actual_amount numeric
) returns public.cash_registers language plpgsql security invoker set search_path = public as $$
declare v_register public.cash_registers; v_expected numeric;
begin
  select * into v_register from public.cash_registers where id = p_cash_register_id for update;
  if not found then raise exception 'Caja no encontrada'; end if;
  if v_register.status = 'closed' then raise exception 'La caja ya está cerrada'; end if;
  select v_register.initial_amount
    + coalesce((select sum(amount) from public.cash_movements where cash_register_id = p_cash_register_id and type = 'income'), 0)
    - coalesce((select sum(amount) from public.cash_movements where cash_register_id = p_cash_register_id and type = 'expense'), 0)
    + coalesce((select sum(amount) from public.payments where cash_register_id = p_cash_register_id and status = 'completed'), 0)
    into v_expected;
  update public.cash_registers
    set status = 'closed', closed_by = auth.uid(), closed_at = now(),
        expected_amount = v_expected, actual_amount = p_actual_amount, difference = p_actual_amount - v_expected,
        updated_at = now()
    where id = p_cash_register_id returning * into v_register;
  return v_register;
end;
$$;

-- Mensajería ----------------------------------------------------------------
create or replace function public.create_conversation(p_name text, p_member_ids uuid[])
returns public.conversations language plpgsql security invoker set search_path = public as $$
declare v_conversation public.conversations; v_member uuid;
begin
  insert into public.conversations (name, is_group, created_by)
  values (nullif(p_name, ''), coalesce(array_length(p_member_ids, 1), 0) + 1 > 1, auth.uid())
  returning * into v_conversation;
  insert into public.conversation_members (conversation_id, user_id) values (v_conversation.id, auth.uid());
  foreach v_member in array p_member_ids loop
    if v_member <> auth.uid() then
      insert into public.conversation_members (conversation_id, user_id)
      values (v_conversation.id, v_member) on conflict do nothing;
    end if;
  end loop;
  return v_conversation;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void language sql security invoker set search_path = public as $$
  update public.conversation_members set last_read_at = now()
  where conversation_id = p_conversation_id and user_id = auth.uid();
$$;

create or replace function public.notify_new_message()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_member uuid; v_sender text; v_conversation text;
begin
  select full_name into v_sender from public.profiles where id = new.sender_id;
  select coalesce(name, 'Mensaje directo') into v_conversation from public.conversations where id = new.conversation_id;
  for v_member in select user_id from public.conversation_members where conversation_id = new.conversation_id and user_id <> new.sender_id loop
    insert into public.notifications (user_id, title, body, type, data)
    values (v_member, v_sender || ' · ' || v_conversation, left(new.body, 120), 'new_message', jsonb_build_object('conversation_id', new.conversation_id));
  end loop;
  return new;
end;
$$;
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages for each row execute function public.notify_new_message();

-- Comprueba que el usuario autenticado creó la conversación.
create or replace function public.is_conversation_creator(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.conversations c
    where c.id = p_conversation_id
      and c.created_by = auth.uid()
  );
$$;

-- Comprueba pertenencia sin provocar recursión de políticas RLS.
create or replace function public.is_conversation_member(p_conversation_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = p_user_id
  );
$$;

-- ===========================================================================
-- Semilla de roles y permisos
-- ===========================================================================
insert into public.roles (name, description) values
  ('admin', 'Acceso completo'),
  ('supervisor', 'Supervisión de operaciones'),
  ('waiter', 'Mesas, pedidos y clientes'),
  ('cook', 'Cocina y estados de preparación'),
  ('cashier', 'Caja, pagos y ventas')
on conflict (name) do nothing;

insert into public.permissions (key, description) values
  ('products.manage', 'Gestionar carta'),
  ('orders.manage', 'Gestionar pedidos'),
  ('kitchen.manage', 'Gestionar cocina'),
  ('cash.manage', 'Gestionar caja y pagos'),
  ('reports.view', 'Ver reportes'),
  ('users.manage', 'Gestionar usuarios'),
  ('queue.manage', 'Gestionar colas'),
  ('messages.use', 'Mensajería interna')
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.name = 'admin'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.name = 'supervisor' and p.key in ('products.manage','orders.manage','kitchen.manage','cash.manage','reports.view','queue.manage','messages.use')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.name = 'waiter' and p.key in ('orders.manage','queue.manage','messages.use')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.name = 'cook' and p.key in ('kitchen.manage','messages.use')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.name = 'cashier' and p.key in ('cash.manage','messages.use')
on conflict do nothing;

-- ===========================================================================
-- Row Level Security
-- ===========================================================================
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.customers enable row level security;
alter table public.reservations enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.cash_registers enable row level security;
alter table public.cash_movements enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.queue_counters enable row level security;
alter table public.queue_turns enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "roles_read" on public.roles;
create policy "roles_read" on public.roles for select to authenticated using (true);
drop policy if exists "permissions_read" on public.permissions;
create policy "permissions_read" on public.permissions for select to authenticated using (true);
drop policy if exists "role_permissions_read" on public.role_permissions;
create policy "role_permissions_read" on public.role_permissions for select to authenticated using (true);

drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles_insert" on public.profiles;
create policy "profiles_insert" on public.profiles for insert to authenticated
with check (id = auth.uid() and role = 'waiter' and active = true);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "categories_read" on public.categories;
create policy "categories_read" on public.categories for select to authenticated using (true);
drop policy if exists "categories_write" on public.categories;
create policy "categories_write" on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "products_read" on public.products;
create policy "products_read" on public.products for select to authenticated using (true);
drop policy if exists "products_write" on public.products;
create policy "products_write" on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "tables_read" on public.restaurant_tables;
create policy "tables_read" on public.restaurant_tables for select to authenticated using (true);
drop policy if exists "tables_write" on public.restaurant_tables;
create policy "tables_write" on public.restaurant_tables for all to authenticated using (public.current_role() in ('admin','supervisor','waiter')) with check (public.current_role() in ('admin','supervisor','waiter'));

drop policy if exists "customers_read" on public.customers;
create policy "customers_read" on public.customers for select to authenticated using (true);
drop policy if exists "customers_write" on public.customers;
create policy "customers_write" on public.customers for all to authenticated using (public.current_role() in ('admin','supervisor','waiter')) with check (public.current_role() in ('admin','supervisor','waiter'));

drop policy if exists "reservations_read" on public.reservations;
create policy "reservations_read" on public.reservations for select to authenticated using (true);
drop policy if exists "reservations_write" on public.reservations;
create policy "reservations_write" on public.reservations for all to authenticated using (public.current_role() in ('admin','supervisor','waiter')) with check (public.current_role() in ('admin','supervisor','waiter'));

drop policy if exists "orders_read" on public.orders;
create policy "orders_read" on public.orders for select to authenticated using (
  public.current_role() in ('admin','supervisor','cook','cashier')
  or waiter_id = auth.uid()
  or exists (select 1 from public.restaurant_tables t where t.id = orders.table_id and t.waiter_id = auth.uid())
);
drop policy if exists "orders_insert" on public.orders;
create policy "orders_insert" on public.orders for insert to authenticated with check (
  public.current_role() in ('admin','supervisor','waiter')
  and (
    public.current_role() in ('admin','supervisor')
    or coalesce(waiter_id, auth.uid()) = auth.uid()
  )
);
drop policy if exists "orders_update" on public.orders;
create policy "orders_update" on public.orders for update to authenticated using (
  public.current_role() in ('admin','supervisor','cook')
  or (public.current_role() = 'waiter' and waiter_id = auth.uid())
) with check (
  public.current_role() in ('admin','supervisor','cook')
  or (public.current_role() = 'waiter' and waiter_id = auth.uid())
);
drop policy if exists "orders_delete" on public.orders;
create policy "orders_delete" on public.orders for delete to authenticated using (public.current_role() = 'admin');

drop policy if exists "order_items_read" on public.order_items;
create policy "order_items_read" on public.order_items for select to authenticated using (true);
drop policy if exists "order_items_write" on public.order_items;
create policy "order_items_write" on public.order_items for all to authenticated using (
  public.current_role() in ('admin','supervisor','waiter')
  or exists (select 1 from public.orders o where o.id = order_items.order_id and o.waiter_id = auth.uid())
) with check (
  public.current_role() in ('admin','supervisor','waiter')
  or exists (select 1 from public.orders o where o.id = order_items.order_id and o.waiter_id = auth.uid())
);

drop policy if exists "order_history_read" on public.order_status_history;
create policy "order_history_read" on public.order_status_history for select to authenticated using (true);
drop policy if exists "order_history_write" on public.order_status_history;
create policy "order_history_write" on public.order_status_history for insert to authenticated with check (changed_by = auth.uid());

drop policy if exists "payments_read" on public.payments;
create policy "payments_read" on public.payments for select to authenticated using (public.current_role() in ('admin','supervisor','cashier'));
drop policy if exists "payments_write" on public.payments;
create policy "payments_write" on public.payments for all to authenticated using (public.current_role() in ('admin','cashier')) with check (public.current_role() in ('admin','cashier'));

drop policy if exists "cash_registers_read" on public.cash_registers;
create policy "cash_registers_read" on public.cash_registers for select to authenticated using (public.current_role() in ('admin','supervisor','cashier'));
drop policy if exists "cash_registers_write" on public.cash_registers;
create policy "cash_registers_write" on public.cash_registers for all to authenticated using (public.current_role() in ('admin','cashier')) with check (public.current_role() in ('admin','cashier'));
drop policy if exists "cash_movements_read" on public.cash_movements;
create policy "cash_movements_read" on public.cash_movements for select to authenticated using (public.current_role() in ('admin','supervisor','cashier'));
drop policy if exists "cash_movements_write" on public.cash_movements;
create policy "cash_movements_write" on public.cash_movements for all to authenticated using (public.current_role() in ('admin','cashier')) with check (public.current_role() in ('admin','cashier'));

drop policy if exists "conversations_read" on public.conversations;
create policy "conversations_read" on public.conversations for select to authenticated using (
  exists (select 1 from public.conversation_members cm where cm.conversation_id = conversations.id and cm.user_id = auth.uid())
);
drop policy if exists "conversations_insert" on public.conversations;
create policy "conversations_insert" on public.conversations for insert to authenticated with check (created_by = auth.uid());
drop policy if exists "conversation_members_read" on public.conversation_members;
create policy "conversation_members_read" on public.conversation_members for select to authenticated
using (public.is_conversation_member(conversation_id));
drop policy if exists "conversation_members_insert" on public.conversation_members;
create policy "conversation_members_insert" on public.conversation_members for insert to authenticated
with check (public.is_conversation_creator(conversation_id));
drop policy if exists "conversation_members_update" on public.conversation_members;
create policy "conversation_members_update" on public.conversation_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "messages_read" on public.messages;
create policy "messages_read" on public.messages for select to authenticated
using (public.is_conversation_member(conversation_id));
drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and public.is_conversation_member(conversation_id)
);

drop policy if exists "queue_read" on public.queue_turns;
create policy "queue_read" on public.queue_turns for select to anon using (true);
drop policy if exists "queue_read_auth" on public.queue_turns;
create policy "queue_read_auth" on public.queue_turns for select to authenticated using (true);
drop policy if exists "queue_write" on public.queue_turns;
create policy "queue_write" on public.queue_turns for all to authenticated using (public.current_role() in ('admin','supervisor','waiter')) with check (public.current_role() in ('admin','supervisor','waiter'));
drop policy if exists "queue_counters_read" on public.queue_counters;
create policy "queue_counters_read" on public.queue_counters for select to authenticated using (true);
drop policy if exists "queue_counters_write" on public.queue_counters;
create policy "queue_counters_write" on public.queue_counters for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "notifications_read" on public.notifications;
create policy "notifications_read" on public.notifications for select to authenticated using (user_id = auth.uid() or user_id is null);
drop policy if exists "notifications_update" on public.notifications;
create policy "notifications_update" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "notifications_insert" on public.notifications;
create policy "notifications_insert" on public.notifications for insert to authenticated
with check (
  user_id = auth.uid()
  or (
    user_id is null
    and public.current_role() in ('admin','supervisor','waiter','cook','cashier')
  )
);

-- ===========================================================================
-- Storage: bucket público de imágenes
-- ===========================================================================
insert into storage.buckets (id, name, public) values ('images', 'images', true)
on conflict (id) do update set public = true;

drop policy if exists "images_public_read" on storage.objects;
create policy "images_public_read" on storage.objects for select using (bucket_id = 'images');
drop policy if exists "images_staff_upload" on storage.objects;
create policy "images_staff_upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'images' and public.current_role() in ('admin','supervisor','waiter')
);
drop policy if exists "images_staff_update" on storage.objects;
create policy "images_staff_update" on storage.objects for update to authenticated using (
  bucket_id = 'images' and public.current_role() in ('admin','supervisor')
);
drop policy if exists "images_staff_delete" on storage.objects;
create policy "images_staff_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'images' and public.current_role() in ('admin','supervisor')
);


-- ===========================================================================
-- Permisos de ejecución de funciones
-- ===========================================================================
revoke all on function public.current_role() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.is_conversation_member(uuid, uuid) from public;
revoke all on function public.is_conversation_creator(uuid) from public;

grant execute on function public.current_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;
grant execute on function public.is_conversation_creator(uuid) to authenticated;

-- El alta de turnos es pública para la pantalla/formulario de cola.
revoke all on function public.next_turn(text, text, integer) from public;
grant execute on function public.next_turn(text, text, integer) to anon, authenticated;

-- ===========================================================================
-- Realtime: publicar tablas utilizadas en pantallas en vivo
-- ===========================================================================
do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.order_items;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.restaurant_tables;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.queue_turns;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; end $$;

commit;
