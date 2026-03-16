-- =============================================================================
-- Multi-Tenant Dental Clinics - PostgreSQL Schema
-- Core tables: patients, appointments, treatments, invoices
-- Prerequisites: clinics, auth.users (Supabase)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- CLINICS (tenant root - create if not exists)
-- -----------------------------------------------------------------------------
create table if not exists clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address_line1 text,
  address_line2 text,
  city text,
  postal_code text,
  phone text,
  email text,
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists clinics_name_idx on clinics(name);

-- Augment clinics if it already exists with minimal columns
alter table clinics add column if not exists address_line1 text;
alter table clinics add column if not exists address_line2 text;
alter table clinics add column if not exists city text;
alter table clinics add column if not exists postal_code text;
alter table clinics add column if not exists phone text;
alter table clinics add column if not exists email text;
alter table clinics add column if not exists timezone text default 'UTC';
alter table clinics add column if not exists updated_at timestamptz default now();

-- -----------------------------------------------------------------------------
-- PATIENTS (clinic-scoped)
-- -----------------------------------------------------------------------------
create table if not exists patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  full_name text not null,
  phone text not null,
  email text,
  date_of_birth date,
  gender text check (gender in ('male', 'female', 'other', 'prefer_not_to_say')),
  address_line1 text,
  address_line2 text,
  city text,
  postal_code text,
  medical_notes text,
  medical_history jsonb default '[]',
  allergies text,
  emergency_contact_name text,
  emergency_contact_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists patients_clinic_id_idx on patients(clinic_id);
create index if not exists patients_clinic_phone_idx on patients(clinic_id, phone);
create index if not exists patients_clinic_email_idx on patients(clinic_id, email) where email is not null and email != '';
create index if not exists patients_clinic_name_idx on patients(clinic_id, full_name);
create index if not exists patients_deleted_at_idx on patients(clinic_id) where deleted_at is null;

-- Augment patients if it already exists
alter table patients add column if not exists medical_history jsonb default '[]';
alter table patients add column if not exists deleted_at timestamptz;

-- -----------------------------------------------------------------------------
-- APPOINTMENTS (clinic-scoped, links patient + dentist)
-- -----------------------------------------------------------------------------
create table if not exists appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid references patients(id) on delete set null,
  dentist_id uuid not null references auth.users(id) on delete restrict,
  start_time timestamptz not null,
  end_time timestamptz not null check (end_time > start_time),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show')),
  appointment_type text not null default 'checkup',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists appointments_clinic_id_idx on appointments(clinic_id);
create index if not exists appointments_clinic_date_idx on appointments(clinic_id, start_time) where deleted_at is null;
create index if not exists appointments_dentist_date_idx on appointments(dentist_id, start_time) where deleted_at is null;
create index if not exists appointments_patient_id_idx on appointments(patient_id) where deleted_at is null;

-- Prevent double booking
create unique index if not exists appointments_no_double_booking on appointments (dentist_id, start_time)
  where deleted_at is null and status not in ('cancelled', 'no_show');

-- -----------------------------------------------------------------------------
-- TREATMENTS (linked to appointments)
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

create index if not exists treatments_appointment_id_idx on treatments(appointment_id);
create index if not exists treatments_appointment_deleted_idx on treatments(appointment_id) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- INVOICES (clinic-scoped, links patient + optional appointment)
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

create index if not exists invoices_clinic_id_idx on invoices(clinic_id);
create index if not exists invoices_patient_id_idx on invoices(patient_id);
create index if not exists invoices_appointment_id_idx on invoices(appointment_id) where appointment_id is not null;
create index if not exists invoices_clinic_status_idx on invoices(clinic_id, status) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- INVOICE_ITEMS (line items for invoices)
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

create index if not exists invoice_items_invoice_id_idx on invoice_items(invoice_id);

-- -----------------------------------------------------------------------------
-- PAYMENTS (linked to invoices)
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

create index if not exists payments_invoice_id_idx on payments(invoice_id);

-- -----------------------------------------------------------------------------
-- UPDATED_AT trigger helper (if not exists)
-- -----------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Triggers for updated_at
drop trigger if exists clinics_updated_at on clinics;
create trigger clinics_updated_at before update on clinics
  for each row execute function set_updated_at();

drop trigger if exists patients_updated_at on patients;
create trigger patients_updated_at before update on patients
  for each row execute function set_updated_at();

drop trigger if exists appointments_updated_at on appointments;
create trigger appointments_updated_at before update on appointments
  for each row execute function set_updated_at();

drop trigger if exists treatments_updated_at on treatments;
create trigger treatments_updated_at before update on treatments
  for each row execute function set_updated_at();

drop trigger if exists invoices_updated_at on invoices;
create trigger invoices_updated_at before update on invoices
  for each row execute function set_updated_at();
