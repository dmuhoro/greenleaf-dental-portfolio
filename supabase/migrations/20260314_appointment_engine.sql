-- Appointment engine: dentist schedules, bookable slots, double-booking prevention.

-- Dentist recurring weekly schedule (availability).
create table if not exists dentist_schedules (
  id uuid primary key default gen_random_uuid(),
  dentist_id uuid not null references auth.users(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),  -- 0=Sun, 6=Sat
  start_time time not null,
  end_time time not null check (end_time > start_time),
  slot_duration_minutes smallint not null default 30 check (slot_duration_minutes between 15 and 120),
  created_at timestamptz not null default now(),
  unique (dentist_id, clinic_id, day_of_week)
);

create index if not exists dentist_schedules_dentist_clinic_idx
  on dentist_schedules(dentist_id, clinic_id);

-- Override: specific dates when dentist is unavailable (vacation, sick, etc.).
create table if not exists dentist_availability_overrides (
  id uuid primary key default gen_random_uuid(),
  dentist_id uuid not null references auth.users(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  override_date date not null,
  is_available boolean not null default false,  -- false = unavailable, true = custom available
  start_time time,   -- when is_available=true, optional custom window
  end_time time,
  created_at timestamptz not null default now(),
  unique (dentist_id, clinic_id, override_date)
);

create index if not exists dentist_availability_overrides_dentist_date_idx
  on dentist_availability_overrides(dentist_id, override_date);

-- Add slot columns to leads (appointments).
alter table leads
  add column if not exists slot_start timestamptz;

alter table leads
  add column if not exists slot_end timestamptz;

-- Dentist assignment for booked slots (needed for availability + double-booking prevention).
alter table leads
  add column if not exists dentist_id uuid references auth.users(id) on delete set null;

create index if not exists leads_slot_start_idx on leads(slot_start) where slot_start is not null;
create index if not exists leads_dentist_slot_idx on leads(dentist_id, slot_start) where dentist_id is not null and slot_start is not null;

-- Prevent double booking: unique (dentist_id, slot_start) for discrete slots.
-- Slots are always at schedule boundaries (e.g. 9:00, 9:30); no overlapping starts.
drop index if exists leads_no_double_booking;
create unique index leads_no_double_booking on leads (dentist_id, slot_start)
  where dentist_id is not null
    and slot_start is not null
    and slot_end is not null
    and status not in ('cancelled', 'no_show');

-- RLS for dentist_schedules.
alter table dentist_schedules enable row level security;

drop policy if exists "staff_select_dentist_schedules" on dentist_schedules;
create policy "staff_select_dentist_schedules"
on dentist_schedules for select to authenticated
using (
  exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid() and sp.clinic_id = dentist_schedules.clinic_id
  )
);

drop policy if exists "owner_manage_dentist_schedules" on dentist_schedules;
create policy "owner_manage_dentist_schedules"
on dentist_schedules for all to authenticated
using (
  exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid() and sp.clinic_id = dentist_schedules.clinic_id and sp.role = 'owner'
  )
)
with check (
  exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid() and sp.clinic_id = dentist_schedules.clinic_id and sp.role = 'owner'
  )
);

-- Public can read schedules (to show availability) - only need to know when dentist works.
drop policy if exists "public_select_dentist_schedules" on dentist_schedules;
create policy "public_select_dentist_schedules"
on dentist_schedules for select to anon
using (true);

-- RLS for dentist_availability_overrides.
alter table dentist_availability_overrides enable row level security;

drop policy if exists "staff_select_overrides" on dentist_availability_overrides;
create policy "staff_select_overrides"
on dentist_availability_overrides for select to authenticated
using (
  exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid() and sp.clinic_id = dentist_availability_overrides.clinic_id
  )
);

drop policy if exists "public_select_overrides" on dentist_availability_overrides;
create policy "public_select_overrides"
on dentist_availability_overrides for select to anon using (true);

drop policy if exists "owner_manage_overrides" on dentist_availability_overrides;
create policy "owner_manage_overrides"
on dentist_availability_overrides for all to authenticated
using (
  exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid() and sp.clinic_id = dentist_availability_overrides.clinic_id and sp.role = 'owner'
  )
)
with check (
  exists (
    select 1 from staff_profiles sp
    where sp.user_id = auth.uid() and sp.clinic_id = dentist_availability_overrides.clinic_id and sp.role = 'owner'
  )
);
