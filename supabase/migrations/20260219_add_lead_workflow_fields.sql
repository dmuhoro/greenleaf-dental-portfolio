-- Multi-tenant groundwork
create table if not exists clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

-- Add workflow and tenant fields to existing leads table.
alter table leads
  add column if not exists clinic_id uuid references clinics(id);

alter table leads
  add column if not exists status text default 'new';

alter table leads
  add column if not exists source text default 'web';

alter table leads
  add column if not exists notes text;

-- Guardrails for workflow values.
alter table leads
  drop constraint if exists leads_status_check;

alter table leads
  add constraint leads_status_check
  check (status in ('new', 'contacted', 'scheduled', 'arrived', 'no_show', 'cancelled', 'completed'));

alter table leads
  drop constraint if exists leads_source_check;

alter table leads
  add constraint leads_source_check
  check (source in ('web', 'reception'));

create index if not exists leads_created_at_idx on leads(created_at desc);
create index if not exists leads_status_idx on leads(status);
create index if not exists leads_clinic_id_idx on leads(clinic_id);
