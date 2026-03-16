-- Multi-clinic and multi-dentist scheduling support.
-- Add dentist assignment to leads (appointments).
alter table leads
  add column if not exists dentist_id uuid references auth.users(id) on delete set null;

create index if not exists leads_dentist_id_idx on leads(dentist_id) where dentist_id is not null;
create index if not exists leads_clinic_dentist_idx on leads(clinic_id, dentist_id) where dentist_id is not null;

-- Add display_name to staff for dentist listings.
alter table staff_profiles
  add column if not exists display_name text;

-- Allow public and staff to list clinics (for web booking clinic selector).
alter table clinics enable row level security;

drop policy if exists "public_select_clinics" on clinics;
create policy "public_select_clinics"
on clinics for select to anon using (true);

drop policy if exists "staff_select_clinics" on clinics;
create policy "staff_select_clinics"
on clinics for select to authenticated using (true);

-- Allow public to list dentists per clinic (for web booking dentist selector).
drop policy if exists "public_select_clinic_dentists" on staff_profiles;
create policy "public_select_clinic_dentists"
on staff_profiles for select to anon
using (role = 'dentist');

-- Allow staff to list dentists in their own clinic.
drop policy if exists "staff_select_clinic_dentists" on staff_profiles;
create policy "staff_select_clinic_dentists"
on staff_profiles for select to authenticated
using (
  role = 'dentist'
  and exists (
    select 1
    from staff_profiles me
    where me.user_id = auth.uid()
      and me.clinic_id = staff_profiles.clinic_id
  )
);
