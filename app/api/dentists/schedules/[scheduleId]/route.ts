import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff, requireRole } from '@/app/lib/auth'

/**
 * DELETE /api/dentists/schedules/[scheduleId]
 * Remove a schedule block (owner only).
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ scheduleId: string }> }
) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!requireRole(staff, ['owner'])) {
      return NextResponse.json({ error: 'Owner role required.' }, { status: 403 })
    }

    const { scheduleId } = await params
    const idCheck = z.string().uuid().safeParse(scheduleId)
    if (!idCheck.success) {
      return NextResponse.json({ error: 'Invalid schedule ID.' }, { status: 400 })
    }

    const { data: schedule, error: fetchError } = await staff.supabase
      .from('dentist_schedules')
      .select('clinic_id')
      .eq('id', idCheck.data)
      .single()

    if (fetchError || !schedule) {
      return NextResponse.json({ error: 'Schedule not found.' }, { status: 404 })
    }

    if (schedule.clinic_id !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    const { error } = await staff.supabase
      .from('dentist_schedules')
      .delete()
      .eq('id', idCheck.data)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete schedule.' },
      { status: 500 }
    )
  }
}
