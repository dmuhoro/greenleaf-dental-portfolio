-- Base leads table for local/dev environments before policies/migrations.
create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null,
  email text,
  service text not null,
  preferred_date date,
  painLevel int not null,
  priority text,
  created_at timestamptz not null default now()
);
