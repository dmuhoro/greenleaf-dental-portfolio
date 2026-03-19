# Greenleaf Dental

Vertical SaaS for dental clinics focused on the daily operational loop:

- patient acquisition
- reception intake
- dentist availability
- appointment scheduling
- reminders
- payment capture
- owner visibility

This branch is a **portfolio-safe case study**. It is meant to show product thinking, backend architecture, and full-stack execution without exposing production secrets or live customer data.

## Why I Built This

Many clinics still run on calls, notebooks, WhatsApp, and fragmented tools. This project is my attempt to turn that operational chaos into a single working system a clinic can run on every day.

The core idea is simple:

> website brings patients in  
> reception moves them through the day  
> scheduling controls clinic time  
> payments track money collected  
> reporting gives the owner operational visibility

## Core Workflows

### 1. Online Booking -> Lead Capture
- public-facing website
- booking flow into the system
- lead creation for clinic follow-up

### 2. Reception Intake
- capture walk-ins and phone calls
- update status across the patient journey
- keep the front desk operating from one surface

### 3. Dentist Availability + Scheduling
- weekly availability templates
- available slot generation
- daily schedule booking

### 4. Daily Operations
- today schedule
- appointment status changes
- owner/reception visibility into live clinic rhythm

### 5. Payments
- basic ledger
- support for cash/card/mobile-money workflows
- foundation for M-Pesa STK integration

### 6. Reminders
- reminder job creation
- worker/manual trigger support
- foundation for reducing no-shows

## Main Screens

- `/` public website and booking entry point
- `/reception` reception intake and queue management
- `/schedule` daily schedule and fast appointment booking
- `/dashboard` owner dashboard and lead oversight
- `/dashboard/schedules` dentist availability management
- `/dashboard/ledger` payments ledger
- `/dashboard/reminders` reminder queue and worker trigger
- `/dashboard/treatments` treatments module foundation
- `/dashboard/invoices` invoices module foundation

## Stack

- **Frontend:** Next.js App Router, TypeScript, Tailwind CSS
- **Backend:** Next.js route handlers
- **Database:** PostgreSQL on Supabase
- **Auth:** Supabase Auth
- **Security:** row-level security, role-based access
- **Infra:** Vercel

## What This Repo Demonstrates

- multi-tenant SaaS thinking
- relational data modeling
- auth + RLS-aware backend work
- scheduling logic
- API design with validation
- operational workflow design
- product engineering mindset around a vertical niche

## Repo Notes

- No real patient data is included.
- No production secrets are included.
- Some integrations are intentionally documented/stubbed for portfolio safety.

## Local Development

```bash
npm install
npm run dev
```

Use `.env.example` as the starting point for local configuration.

## Database

SQL migrations live in `supabase/migrations/`.

After applying migrations, refresh the schema cache:

```sql
select pg_notify('pgrst','reload schema');
```

## Portfolio Notes

If you are reviewing this repo for hiring, consulting, or collaboration:

- start with `docs/CASE_STUDY.md`
- then review the route handlers under `app/api/`
- then review the workflow screens under `app/`

## Public-Safety Note

This branch is safe to share publicly, but it should still be treated as a **portfolio artifact**, not a production deployment blueprint.
