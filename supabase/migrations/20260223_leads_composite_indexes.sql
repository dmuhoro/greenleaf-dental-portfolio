-- Composite indexes for clinic-scoped status and date queries.
create index if not exists leads_clinic_status_idx on leads(clinic_id, status);
create index if not exists leads_clinic_created_at_idx on leads(clinic_id, created_at desc);
