-- Ensure display_name exists, de-duplicate staff_profiles by user_id, and enforce uniqueness.
alter table staff_profiles
  add column if not exists display_name text;

-- Remove duplicate staff_profiles rows (keep the most recent by created_at if available).
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_name = 'staff_profiles' and column_name = 'created_at'
  ) then
    delete from staff_profiles a
    using staff_profiles b
    where a.user_id = b.user_id
      and a.created_at < b.created_at;
  else
    delete from staff_profiles a
    using staff_profiles b
    where a.user_id = b.user_id
      and a.ctid < b.ctid;
  end if;
end $$;

-- Enforce one profile per user.
do $$
begin
  if not exists (
    select 1
    from information_schema.table_constraints
    where table_name = 'staff_profiles'
      and constraint_name = 'staff_profiles_user_id_unique'
      and constraint_type = 'UNIQUE'
  ) then
    alter table staff_profiles
      add constraint staff_profiles_user_id_unique unique (user_id);
  end if;
end $$;
