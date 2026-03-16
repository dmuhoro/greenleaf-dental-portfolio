-- Minimal payments ledger for daily revenue visibility.

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  lead_id uuid references leads(id) on delete set null,
  patient_id uuid references patients(id) on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  method text not null check (method in ('cash', 'mpesa', 'card', 'bank_transfer', 'other')),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists payments_clinic_paid_at_idx on payments(clinic_id, paid_at desc);
create index if not exists payments_clinic_method_idx on payments(clinic_id, method);

alter table payments enable row level security;

drop policy if exists "staff_select_clinic_payments" on payments;
create policy "staff_select_clinic_payments"
on payments for select
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = payments.clinic_id
  )
);

drop policy if exists "staff_insert_clinic_payments" on payments;
create policy "staff_insert_clinic_payments"
on payments for insert
to authenticated
with check (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = payments.clinic_id
  )
);

