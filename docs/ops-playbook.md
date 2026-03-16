# Ops Playbook (Pilot)

This is the minimum ops setup to run a 30-day clinic pilot with low anxiety.

## Goals

- Catch errors quickly (observability).
- Keep automations running (worker/cron).
- Be able to recover from mistakes (data safety).

## Environment Variables (Vercel)

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `DEFAULT_CLINIC_ID` (or `NEXT_PUBLIC_DEFAULT_CLINIC_ID`)

Server-only (do not prefix with `NEXT_PUBLIC_`):

- `SUPABASE_SERVICE_ROLE_KEY` (required for cron worker endpoints)
- `REMINDER_CRON_SECRET` (required to call `/api/reminders/run`)
- `SMS_PROVIDER` (`africastalking` or `twilio`)
- `AFRICASTALKING_USERNAME`
- `AFRICASTALKING_API_KEY`
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_FROM_NUMBER`
- `MPESA_CONSUMER_KEY`
- `MPESA_CONSUMER_SECRET`
- `MPESA_SHORTCODE`
- `MPESA_PASSKEY`
- `MPESA_CALLBACK_URL`
- `MPESA_CALLBACK_SECRET` (optional but recommended)
- `MPESA_BASE_URL` (default `https://sandbox.safaricom.co.ke`)
- `MPESA_TRANSACTION_TYPE` (default `CustomerPayBillOnline`)

## Automation Worker

### Reminders

We create reminder jobs when a scheduled appointment lead is created:

- `appointment_reminder_24h`
- `appointment_reminder_2h`

Current sender is stubbed: the worker marks jobs as `sent`.

### Cron trigger

Call this endpoint every 1-5 minutes:

- `GET /api/reminders/run?secret=<REMINDER_CRON_SECRET>`

Recommended setup:

- Configure a Vercel Cron to call it.
- Keep the secret long and random.

## Observability (Minimum Viable)

1. Vercel deployment alerts + logs
2. Supabase logs (API + DB)
3. Add an error tracker (Sentry) when ready
   - Track: API errors, failed cron runs, failed inserts due to RLS/constraints

## Data Safety

### Backups

- Ensure Supabase daily backups are enabled on your plan.
- Before any schema migration: export a snapshot (or at least confirm last backup time).

### Recovery drill (do once before pilot)

- Confirm you can restore to a point-in-time or export data.
- Confirm how long restore takes and what you lose.

### Emergency export

If a clinic is blocked, your fastest trust move is data export:

- Leads list (CSV)
- Today schedule (CSV)
- Patients list (CSV)

## Incident Response (Pilot)

When something breaks:

1. Get the clinic unblocked (workaround or quick fix).
2. Capture the exact time + user + workflow step.
3. Fix with the smallest change, ship, and verify in prod.
4. Write down the root cause and a regression test to prevent repeats.
