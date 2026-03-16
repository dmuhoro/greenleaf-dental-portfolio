import { NextRequest, NextResponse } from 'next/server'

import { getSupabaseAdminClient } from '@/app/lib/supabase-admin'
import { getAuthenticatedStaff, requireRole } from '@/app/lib/auth'
import { sendSms } from '@/app/lib/sms'

function isAuthorizedCron(request: NextRequest): boolean {
  const expected = process.env.REMINDER_CRON_SECRET
  if (!expected) return false

  const header = request.headers.get('x-cron-secret')
  if (header && header === expected) return true

  const querySecret = request.nextUrl.searchParams.get('secret')
  if (querySecret && querySecret === expected) return true

  return false
}

/**
 * GET /api/reminders/run
 * Cron-friendly worker: marks due reminder_jobs as sent (stub sender).
 *
 * Security:
 * - REMINDER_CRON_SECRET via `x-cron-secret` header or `?secret=`
 *
 * Requires server-only env:
 * - SUPABASE_SERVICE_ROLE_KEY
 */
async function processReminders() {
  const supabase = getSupabaseAdminClient()
  const nowIso = new Date().toISOString()

  const { data: due, error } = await supabase
    .from('reminder_jobs')
    .select('id, lead_id, channel, template, scheduled_for')
    .eq('status', 'pending')
    .lte('scheduled_for', nowIso)
    .order('scheduled_for', { ascending: true })
    .limit(100)

  if (error) {
    return { error: error.message }
  }

  const jobs = (due ?? []) as {
    id: string
    lead_id: string | null
    channel: 'sms' | 'whatsapp'
    template: string
    scheduled_for: string
  }[]

  if (jobs.length === 0) {
    return { processed: 0, failed: 0 }
  }

  let processed = 0
  let failed = 0

  for (const job of jobs) {
    if (!job.lead_id) {
      failed += 1
      await supabase.from('reminder_jobs').update({ status: 'failed' }).eq('id', job.id)
      continue
    }

    const { data: lead } = await supabase
      .from('leads')
      .select('full_name, phone, slot_start')
      .eq('id', job.lead_id)
      .single()

    if (!lead?.phone) {
      failed += 1
      await supabase.from('reminder_jobs').update({ status: 'failed' }).eq('id', job.id)
      continue
    }

    const message = buildReminderMessage({
      template: job.template,
      name: lead.full_name ?? 'patient',
      slotStartIso: lead.slot_start ?? null,
    })

    try {
      if (job.channel === 'sms') {
        await sendSms(lead.phone, message)
      } else {
        // WhatsApp channel is not wired yet.
        throw new Error('WhatsApp channel not configured')
      }

      await supabase.from('reminder_jobs').update({ status: 'sent' }).eq('id', job.id)
      processed += 1
    } catch {
      failed += 1
      await supabase.from('reminder_jobs').update({ status: 'failed' }).eq('id', job.id)
    }
  }

  return { processed, failed }
}

export async function GET(request: NextRequest) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const result = await processReminders()
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to process reminders.' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/reminders/run
 * Manual trigger for owners (no cron secret required).
 */
export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!requireRole(staff, ['owner'])) {
      return NextResponse.json({ error: 'Owner role required.' }, { status: 403 })
    }

    const result = await processReminders()
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to process reminders.' },
      { status: 500 }
    )
  }
}

function buildReminderMessage(args: { template: string; name: string; slotStartIso: string | null }) {
  const timePart = args.slotStartIso
    ? new Date(args.slotStartIso).toLocaleString()
    : 'your appointment time'

  if (args.template === 'appointment_reminder_2h') {
    return `Reminder: ${args.name}, your appointment is in about 2 hours (${timePart}). Please arrive on time.`
  }

  return `Reminder: ${args.name}, your appointment is scheduled for ${timePart}. Reply if you need to reschedule.`
}
