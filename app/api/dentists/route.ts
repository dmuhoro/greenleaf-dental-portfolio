/**
 * GET /api/dentists
 * Staff-only: list dentists for the authenticated staff member's clinic.
 */
import { NextRequest, NextResponse } from 'next/server'

import { getAuthenticatedStaff } from '@/app/lib/auth'

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data, error } = await staff.supabase
      .from('staff_profiles')
      .select('user_id, display_name')
      .eq('clinic_id', staff.profile.clinic_id)
      .eq('role', 'dentist')
      .order('user_id', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({
      data: (data ?? []).map((row) => ({
        id: row.user_id,
        label: row.display_name || row.user_id,
      })),
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load dentists.' },
      { status: 500 }
    )
  }
}
