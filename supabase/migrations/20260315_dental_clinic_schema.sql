-- =============================================================================
-- Dental Clinic Operating System - Core Schema
-- Multi-tenant, API-first, supports daily clinic workflow
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CLINIC MANAGEMENT (augment existing)
-- -----------------------------------------------------------------------------
alter table clinics
  add column if not exists address_line1 text,
  add column if not exists address_line2 text,
  add column if not exists city text,
  add column if not exists postal_code text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists timezone text default 'UTC',
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists clinics_updated_at on clinics;
create trigger clinics_updated_at
  before update on clinics
  for each row execute function set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. STAFF MANAGEMENT (augment existing)
-- -----------------------------------------------------------------------------
alter table staff_profiles
  drop constraint if exists staff_profiles_role_check;

alter table staff_profiles
  add constraint staff_profiles_role_check
  check (role in ('owner', 'dentist', 'assistant', 'receptionist', 'reception'));

-- Keep 'reception' as alias for backwards compat; normalize to 'receptionist'
comment on column staff_profiles.role is 'owner, dentist, assistant, receptionist (reception=alias)';

alter table staff_profiles
  add column if not exists permissions jsonb default '{}',
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists staff_profiles_updated_at on staff_profiles;
create trigger staff_profiles_updated_at
  before update on staff_profiles
  for each row execute function set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. PATIENTS (augment existing)
-- -----------------------------------------------------------------------------
alter table patients
  add column if not exists medical_history jsonb default '[]',
  add column if not exists deleted_at timestamptz;

create index if not exists patients_deleted_at_idx on patients(clinic_id) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- 4. APPOINTMENTS (canonical schedule - supports daily view, prevents conflicts)
-- -----------------------------------------------------------------------------
create table if not exists appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid references patients(id) on delete set null,
  dentist_id uuid not null references auth.users(id) on delete restrict,
  lead_id uuid references leads(id) on delete set null,
  start_time timestamptz not null,
  end_time timestamptz not null check (end_time > start_time),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show')),
  appointment_type text not null default 'checkup',
  notes text,
  source text default 'reception' check (source in ('web', 'reception')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists appointments_clinic_date_idx on appointments(clinic_id, start_time) where deleted_at is null;
create index if not exists appointments_dentist_date_idx on appointments(dentist_id, start_time) where deleted_at is null;
create index if not exists appointments_patient_idx on appointments(patient_id) where deleted_at is null;

-- Prevent double booking: no overlapping slots for same dentist
create unique index appointments_no_double_booking on appointments (dentist_id, start_time)
  where deleted_at is null and status not in ('cancelled', 'no_show');

drop trigger if exists appointments_updated_at on appointments;
create trigger appointments_updated_at
  before update on appointments
  for each row execute function set_updated_at();

alter table appointments enable row level security;

drop policy if exists "staff_select_clinic_appointments" on appointments;
create policy "staff_select_clinic_appointments" on appointments for select to authenticated
using (
  exists (select 1 from staff_profiles sp where sp.user_id = auth.uid() and sp.clinic_id = appointments.clinic_id)
);

drop policy if exists "staff_insert_clinic_appointments" on appointments;
create policy "staff_insert_clinic_appointments" on appointments for insert to authenticated
with check (
  exists (select 1 from staff_profiles sp where sp.user_id = auth.uid() and sp.clinic_id = appointments.clinic_id)
);

drop policy if exists "staff_update_clinic_appointments" on appointments;
create policy "staff_update_clinic_appointments" on appointments for update to authenticated
using (
  exists (select 1 from staff_profiles sp where sp.user_id = auth.uid() and sp.clinic_id = appointments.clinic_id)
)
with check (
  exists (select 1 from staff_profiles sp where sp.user_id = auth.uid() and sp.clinic_id = appointments.clinic_id)
);

-- -----------------------------------------------------------------------------
-- 5. TREATMENTS (linked to appointments)
-- -----------------------------------------------------------------------------
create table if not exists treatments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references appointments(id) on delete cascade,
  procedure_type text not null,
  tooth_number text,
  notes text,
  cost numeric(12, 2) not null default 0 check (cost >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists treatments_appointment_idx on treatments(appointment_id) where deleted_at is null;

drop trigger if exists treatments_updated_at on treatments;
create trigger treatments_updated_at
  before update on treatments
  for each row execute function set_updated_at();

alter table treatments enable row level security;

drop policy if exists "staff_select_clinic_treatments" on treatments;
create policy "staff_select_clinic_treatments" on treatments for select to authenticated
using (
  exists (
    select 1 from appointments a
    join staff_profiles sp on sp.clinic_id = a.clinic_id and sp.user_id = auth.uid()
    where a.id = treatments.appointment_id
  )
);

drop policy if exists "staff_manage_clinic_treatments" on treatments;
create policy "staff_manage_clinic_treatments" on treatments for all to authenticated
using (
  exists (
    select 1 from appointments a
    join staff_profiles sp on sp.clinic_id = a.clinic_id and sp.user_id = auth.uid()
    where a.id = treatments.appointment_id
  )
)
with check (
  exists (
    select 1 from appointments a
    join staff_profiles sp on sp.clinic_id = a.clinic_id and sp.user_id = auth.uid()
    where a.id = treatments.appointment_id
  )
);

-- -----------------------------------------------------------------------------
-- 6. INVOICES
-- -----------------------------------------------------------------------------
create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete restrict,
  appointment_id uuid references appointments(id) on delete set null,
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  status text not null default 'unpaid'
    check (status in ('unpaid', 'partial', 'paid', 'cancelled')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists invoices_clinic_idx on invoices(clinic_id) where deleted_at is null;
create index if not exists invoices_patient_idx on invoices(patient_id) where deleted_at is null;
create index if not exists invoices_status_idx on invoices(clinic_id, status) where deleted_at is null;

drop trigger if exists invoices_updated_at on invoices;
create trigger invoices_updated_at
  before update on invoices
  for each row execute function set_updated_at();

alter table invoices enable row level security;

drop policy if exists "staff_select_clinic_invoices" on invoices;
create policy "staff_select_clinic_invoices" on invoices for select to authenticated
using (
  exists (select 1 from staff_profiles sp where sp.user_id = auth.uid() and sp.clinic_id = invoices.clinic_id)
);

drop policy if exists "staff_manage_clinic_invoices" on invoices;
create policy "staff_manage_clinic_invoices" on invoices for all to authenticated
using (
  exists (select 1 from staff_profiles sp where sp.user_id = auth.uid() and sp.clinic_id = invoices.clinic_id)
)
with check (
  exists (select 1 from staff_profiles sp where sp.user_id = auth.uid() and sp.clinic_id = invoices.clinic_id)
);

-- -----------------------------------------------------------------------------
-- 7. INVOICE ITEMS (line items from treatments or manual)
-- -----------------------------------------------------------------------------
create table if not exists invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  treatment_id uuid references treatments(id) on delete set null,
  description text not null,
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  unit_amount numeric(12, 2) not null default 0 check (unit_amount >= 0),
  total_amount numeric(12, 2) not null generated always as (quantity * unit_amount) stored,
  created_at timestamptz not null default now()
);

create index if not exists invoice_items_invoice_idx on invoice_items(invoice_id);

alter table invoice_items enable row level security;

drop policy if exists "staff_select_clinic_invoice_items" on invoice_items;
create policy "staff_select_clinic_invoice_items" on invoice_items for select to authenticated
using (
  exists (
    select 1 from invoices i
    join staff_profiles sp on sp.clinic_id = i.clinic_id and sp.user_id = auth.uid()
    where i.id = invoice_items.invoice_id
  )
);

drop policy if exists "staff_manage_clinic_invoice_items" on invoice_items;
create policy "staff_manage_clinic_invoice_items" on invoice_items for all to authenticated
using (
  exists (
    select 1 from invoices i
    join staff_profiles sp on sp.clinic_id = i.clinic_id and sp.user_id = auth.uid()
    where i.id = invoice_items.invoice_id
  )
)
with check (
  exists (
    select 1 from invoices i
    join staff_profiles sp on sp.clinic_id = i.clinic_id and sp.user_id = auth.uid()
    where i.id = invoice_items.invoice_id
  )
);

-- -----------------------------------------------------------------------------
-- 8. PAYMENTS
-- -----------------------------------------------------------------------------
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'card', 'bank_transfer', 'insurance', 'other')),
  payment_date timestamptz not null default now(),
  reference text,
  created_at timestamptz not null default now()
);

create index if not exists payments_invoice_idx on payments(invoice_id);

alter table payments enable row level security;

drop policy if exists "staff_select_clinic_payments" on payments;
create policy "staff_select_clinic_payments" on payments for select to authenticated
using (
  exists (
    select 1 from invoices i
    join staff_profiles sp on sp.clinic_id = i.clinic_id and sp.user_id = auth.uid()
    where i.id = payments.invoice_id
  )
);

drop policy if exists "staff_insert_clinic_payments" on payments;
create policy "staff_insert_clinic_payments" on payments for insert to authenticated
with check (
  exists (
    select 1 from invoices i
    join staff_profiles sp on sp.clinic_id = i.clinic_id and sp.user_id = auth.uid()
    where i.id = payments.invoice_id
  )
);

-- -----------------------------------------------------------------------------
-- 9. TRIGGER: Update invoice status from payments
-- -----------------------------------------------------------------------------
create or replace function update_invoice_status()
returns trigger as $$
declare
  total_paid numeric;
  inv_total numeric;
begin
  select total_amount into inv_total from invoices where id = coalesce(new.invoice_id, old.invoice_id);
  select coalesce(sum(amount), 0) into total_paid from payments where invoice_id = coalesce(new.invoice_id, old.invoice_id);
  update invoices set
    status = case
      when total_paid >= inv_total then 'paid'
      when total_paid > 0 then 'partial'
      else 'unpaid'
    end,
    updated_at = now()
  where id = coalesce(new.invoice_id, old.invoice_id);
  return coalesce(new, old);
end;
$$ language plpgsql;

drop trigger if exists payments_update_invoice_status on payments;
create trigger payments_update_invoice_status
  after insert or update or delete on payments
  for each row execute function update_invoice_status();
