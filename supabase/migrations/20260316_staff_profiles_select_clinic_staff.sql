-- Allow staff to view clinic staff profiles (needed for dentist lists).
drop policy if exists "staff_select_clinic_staff" on staff_profiles;
create policy "staff_select_clinic_staff"
on staff_profiles for select
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = staff_profiles.clinic_id
  )
);
