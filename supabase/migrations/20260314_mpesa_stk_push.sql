-- M-Pesa STK Push tracking (async payments).

create table if not exists mpesa_stk_push_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  lead_id uuid references leads(id) on delete set null,
  patient_id uuid references patients(id) on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  phone text not null,
  account_reference text not null,
  transaction_desc text not null,
  merchant_request_id text,
  checkout_request_id text,
  result_code integer,
  result_desc text,
  mpesa_receipt_number text,
  status text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  raw_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mpesa_stk_push_requests_clinic_created_idx
  on mpesa_stk_push_requests(clinic_id, created_at desc);

create index if not exists mpesa_stk_push_requests_checkout_idx
  on mpesa_stk_push_requests(checkout_request_id);

create index if not exists mpesa_stk_push_requests_status_idx
  on mpesa_stk_push_requests(status);

alter table mpesa_stk_push_requests enable row level security;

drop policy if exists "staff_select_clinic_mpesa_requests" on mpesa_stk_push_requests;
create policy "staff_select_clinic_mpesa_requests"
on mpesa_stk_push_requests for select
to authenticated
using (
  exists (
    select 1
    from staff_profiles sp
    where sp.user_id = auth.uid()
      and sp.clinic_id = mpesa_stk_push_requests.clinic_id
  )
);

