-- Patient records module: persistent patient profiles linked to appointment leads.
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
  allergies text,
  emergency_contact_name text,
  emergency_contact_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists patients_clinic_id_idx on patients(clinic_id);
create index if not exists patients_clinic_phone_idx on patients(clinic_id, phone);
create index if not exists patients_clinic_email_idx on patients(clinic_id, email) where email is not null and email != '';
create index if not exists patients_full_name_idx on patients(clinic_id, full_name);

-- Link leads (appointments) to patients when converted.
alter table leads
  add column if not exists patient_id uuid references patients(id) on delete set null;

create index if not exists leads_patient_id_idx on leads(patient_id) where patient_id is not null;

-- Updated-at trigger for patients.
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists patients_updated_at on patients;
create trigger patients_updated_at
  before update on patients
  for each row execute function set_updated_at();

alter table patients enable row level security;

-- Staff can only view patients for their clinic.
drop policy if exists "staff_select_clinic_patients" on patients;
create policy "staff_select_clinic_patients"
on patients for select
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = patients.clinic_id
  )
);

-- Staff can insert patients for their clinic.
drop policy if exists "staff_insert_clinic_patients" on patients;
create policy "staff_insert_clinic_patients"
on patients for insert
to authenticated
with check (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = patients.clinic_id
  )
);

-- Staff can update patients for their clinic.
drop policy if exists "staff_update_clinic_patients" on patients;
create policy "staff_update_clinic_patients"
on patients for update
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = patients.clinic_id
  )
)
with check (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = patients.clinic_id
  )
);
