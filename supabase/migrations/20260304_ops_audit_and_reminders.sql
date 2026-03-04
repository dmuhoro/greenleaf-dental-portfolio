-- Audit log for lead activity timeline and operational metrics.
create table if not exists lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  actor_role text not null check (actor_role in ('owner', 'dentist', 'reception')),
  event_type text not null check (event_type in ('lead_created', 'status_change', 'note_updated')),
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);

create index if not exists lead_events_clinic_created_at_idx on lead_events(clinic_id, created_at desc);
create index if not exists lead_events_lead_created_at_idx on lead_events(lead_id, created_at desc);

alter table lead_events enable row level security;

drop policy if exists "staff_select_clinic_lead_events" on lead_events;
create policy "staff_select_clinic_lead_events"
on lead_events for select
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = lead_events.clinic_id
  )
);

drop policy if exists "staff_insert_clinic_lead_events" on lead_events;
create policy "staff_insert_clinic_lead_events"
on lead_events for insert
to authenticated
with check (
  actor_id = auth.uid()
  and exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = lead_events.clinic_id
  )
);

-- Reminder queue stub for future SMS/WhatsApp automation jobs.
create table if not exists reminder_jobs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  lead_id uuid references leads(id) on delete set null,
  channel text not null check (channel in ('sms', 'whatsapp')),
  template text not null,
  payload jsonb not null default '{}'::jsonb,
  scheduled_for timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists reminder_jobs_clinic_status_scheduled_idx
  on reminder_jobs(clinic_id, status, scheduled_for asc);

alter table reminder_jobs enable row level security;

drop policy if exists "staff_select_clinic_reminder_jobs" on reminder_jobs;
create policy "staff_select_clinic_reminder_jobs"
on reminder_jobs for select
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = reminder_jobs.clinic_id
  )
);

drop policy if exists "staff_insert_clinic_reminder_jobs" on reminder_jobs;
create policy "staff_insert_clinic_reminder_jobs"
on reminder_jobs for insert
to authenticated
with check (
  created_by = auth.uid()
  and exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = reminder_jobs.clinic_id
  )
);
