-- Staff profile for clinic-scoped access control
create table if not exists staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  role text not null check (role in ('owner', 'dentist', 'reception')),
  created_at timestamptz not null default now()
);

create index if not exists staff_profiles_clinic_idx on staff_profiles(clinic_id);

alter table staff_profiles enable row level security;
alter table leads enable row level security;

-- Keep public website booking open, but only for web-source records.
drop policy if exists "Allow public form submissions" on leads;
drop policy if exists "allow_public_web_form_insert" on leads;
create policy "allow_public_web_form_insert"
on leads for insert
to anon
with check (
  source = 'web'
);

-- Staff can only view and update leads for their clinic.
drop policy if exists "staff_select_clinic_leads" on leads;
create policy "staff_select_clinic_leads"
on leads for select
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = leads.clinic_id
  )
);

drop policy if exists "staff_update_clinic_leads" on leads;
create policy "staff_update_clinic_leads"
on leads for update
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = leads.clinic_id
  )
)
with check (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = leads.clinic_id
  )
);

-- Allow authenticated staff to insert reception-created rows for their clinic.
drop policy if exists "staff_insert_clinic_leads" on leads;
create policy "staff_insert_clinic_leads"
on leads for insert
to authenticated
with check (
  source = 'reception'
  and exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = leads.clinic_id
  )
);

-- Staff can read their own profile only.
drop policy if exists "staff_select_own_profile" on staff_profiles;
create policy "staff_select_own_profile"
on staff_profiles for select
to authenticated
using (auth.uid() = user_id);
