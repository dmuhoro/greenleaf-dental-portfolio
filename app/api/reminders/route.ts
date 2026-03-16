import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const querySchema = z.object({
  limit: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 50))
    .refine((n) => Number.isFinite(n) && n > 0 && n <= 200, 'limit must be 1-200')
    .optional(),
})

/**
 * GET /api/reminders
 * Clinic-scoped reminder job visibility for staff.
 */
export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const parsed = querySchema.safeParse({
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    })
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const clinicId = staff.profile.clinic_id
    const limit = parsed.data.limit ?? 50
    const nowIso = new Date().toISOString()

    const [{ count: pendingTotal, error: pendingTotalError }, { count: pendingDue, error: pendingDueError }] =
      await Promise.all([
        staff.supabase
          .from('reminder_jobs')
          .select('id', { count: 'exact', head: true })
          .eq('clinic_id', clinicId)
          .eq('status', 'pending'),
        staff.supabase
          .from('reminder_jobs')
          .select('id', { count: 'exact', head: true })
          .eq('clinic_id', clinicId)
          .eq('status', 'pending')
          .lte('scheduled_for', nowIso),
      ])

    if (pendingTotalError) {
      return NextResponse.json({ error: pendingTotalError.message }, { status: 400 })
    }
    if (pendingDueError) {
      return NextResponse.json({ error: pendingDueError.message }, { status: 400 })
    }

    const { data: upcoming, error: upcomingError } = await staff.supabase
      .from('reminder_jobs')
      .select('id, lead_id, channel, template, scheduled_for, status, created_at')
      .eq('clinic_id', clinicId)
      .eq('status', 'pending')
      .order('scheduled_for', { ascending: true })
      .limit(limit)

    if (upcomingError) {
      return NextResponse.json({ error: upcomingError.message }, { status: 400 })
    }

    const { data: recentSent, error: recentSentError } = await staff.supabase
      .from('reminder_jobs')
      .select('id, lead_id, channel, template, scheduled_for, status, created_at')
      .eq('clinic_id', clinicId)
      .eq('status', 'sent')
      .order('scheduled_for', { ascending: false })
      .limit(20)

    if (recentSentError) {
      return NextResponse.json({ error: recentSentError.message }, { status: 400 })
    }

    const { data: recentFailed } = await staff.supabase
      .from('reminder_jobs')
      .select('id, lead_id, channel, template, scheduled_for, status, created_at')
      .eq('clinic_id', clinicId)
      .eq('status', 'failed')
      .order('scheduled_for', { ascending: false })
      .limit(20)

    return NextResponse.json({
      now: nowIso,
      clinic_id: clinicId,
      stats: {
        pending_total: pendingTotal ?? 0,
        pending_due: pendingDue ?? 0,
      },
      upcoming: upcoming ?? [],
      recent_sent: recentSent ?? [],
      recent_failed: recentFailed ?? [],
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load reminders.' },
      { status: 500 }
    )
  }
}
