create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role text not null default 'client' check (role in ('admin', 'client')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), coalesce(new.email, ''))
  on conflict (id) do update set full_name = excluded.full_name, email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert or update of email on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id),
  title text not null,
  event_date date not null,
  venue text not null,
  event_type text,
  band_configuration text check (band_configuration is null or band_configuration in ('Two-piece', 'Four-piece', 'Eleven-piece')),
  performance_duration text,
  audience_size integer check (audience_size is null or audience_size >= 0),
  budget numeric(12,2) check (budget is null or budget >= 0),
  special_requirements text not null default '',
  status text not null default 'enquiry'
    check (status in ('enquiry', 'quoted', 'confirmed', 'in_production', 'completed', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  tax numeric(12,2) not null default 0 check (tax >= 0),
  total numeric(12,2) not null check (total >= 0),
  deposit_percent numeric(5,2) not null default 50 check (deposit_percent between 0 and 100),
  deposit numeric(12,2) not null default 0 check (deposit >= 0),
  balance numeric(12,2) not null check (balance >= 0),
  currency text not null default 'GHS',
  status text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'declined', 'invoiced')),
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null unique references public.quotations(id),
  booking_id uuid not null references public.bookings(id),
  client_id uuid not null references public.profiles(id),
  amount numeric(12,2) not null check (amount >= 0),
  balance numeric(12,2) not null check (balance >= 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid')),
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  method text not null default 'bank_transfer',
  reference text,
  paid_at timestamptz not null default now()
);

create table if not exists public.event_preparation (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  musicians jsonb not null default '[]'::jsonb,
  rehearsal_date date,
  production_requirements text not null default '',
  technical_rider text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  title text not null,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  description text not null,
  created_at timestamptz not null default now()
);

create index if not exists bookings_client_date_idx on public.bookings(client_id, event_date);
create index if not exists bookings_status_idx on public.bookings(status);
create index if not exists quotations_client_created_idx on public.quotations(client_id, created_at desc);
create index if not exists invoices_client_created_idx on public.invoices(client_id, created_at desc);
create index if not exists checklist_booking_idx on public.checklist_items(booking_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists bookings_set_updated_at on public.bookings;
create trigger bookings_set_updated_at before update on public.bookings
for each row execute procedure public.set_updated_at();
drop trigger if exists event_preparation_set_updated_at on public.event_preparation;
create trigger event_preparation_set_updated_at before update on public.event_preparation
for each row execute procedure public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.bookings enable row level security;
alter table public.quotations enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.event_preparation enable row level security;
alter table public.checklist_items enable row level security;
alter table public.activity_log enable row level security;

-- Remove existing policies before recreating them

drop policy if exists "Profiles are visible to their owner" on public.profiles;
drop policy if exists "Clients can create own bookings" on public.bookings;
drop policy if exists "Bookings visible to owner" on public.bookings;
drop policy if exists "Clients can view own quotations" on public.quotations;
drop policy if exists "Clients can view own invoices" on public.invoices;
drop policy if exists "Clients can view own payments" on public.payments;
drop policy if exists "Event preparation visible to booking owner" on public.event_preparation;
drop policy if exists "Checklist visible to booking owner" on public.checklist_items;
drop policy if exists "Activity visible to booking owner" on public.activity_log;

-- Recreate policies

create policy "Profiles are visible to their owner" on public.profiles
  for select using (auth.uid() = id);

create policy "Clients can create own bookings" on public.bookings
  for insert with check (auth.uid() = client_id);

create policy "Bookings visible to owner" on public.bookings
  for select using (auth.uid() = client_id);

create policy "Clients can view own quotations" on public.quotations
  for select using (auth.uid() = client_id);

create policy "Clients can view own invoices" on public.invoices
  for select using (auth.uid() = client_id);

create policy "Clients can view own payments" on public.payments
  for select using (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id and i.client_id = auth.uid()
    )
  );

create policy "Event preparation visible to booking owner" on public.event_preparation
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_id and b.client_id = auth.uid()
    )
  );

create policy "Checklist visible to booking owner" on public.checklist_items
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_id and b.client_id = auth.uid()
    )
  );

create policy "Activity visible to booking owner" on public.activity_log
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_id and b.client_id = auth.uid()
    )
  );
  for select using (auth.uid() = id);
create policy "Clients can create own bookings" on public.bookings
  for insert with check (auth.uid() = client_id);
create policy "Bookings visible to owner" on public.bookings
  for select using (auth.uid() = client_id);
create policy "Clients can view own quotations" on public.quotations
  for select using (auth.uid() = client_id);
create policy "Clients can view own invoices" on public.invoices
  for select using (auth.uid() = client_id);
create policy "Clients can view own payments" on public.payments
  for select using (exists (
    select 1 from public.invoices i where i.id = invoice_id and i.client_id = auth.uid()
  ));
create policy "Event preparation visible to booking owner" on public.event_preparation
  for select using (exists (
    select 1 from public.bookings b where b.id = booking_id and b.client_id = auth.uid()
  ));
create policy "Checklist visible to booking owner" on public.checklist_items
  for select using (exists (
    select 1 from public.bookings b where b.id = booking_id and b.client_id = auth.uid()
  ));
create policy "Activity visible to booking owner" on public.activity_log
  for select using (exists (
    select 1 from public.bookings b where b.id = booking_id and b.client_id = auth.uid()
  ));
