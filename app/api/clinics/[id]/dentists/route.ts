import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getSupabaseClient } from '@/app/lib/supabase'

/**
 * GET /api/clinics/[id]/dentists
 * Public: list dentists for a clinic (for web booking dentist selector).
 * No auth required.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const idCheck = z.string().uuid().safeParse(id)
    if (!idCheck.success) {
      return NextResponse.json({ error: 'Invalid clinic ID.' }, { status: 400 })
    }

    const supabase = getSupabaseClient()

    const { data, error } = await supabase
      .from('staff_profiles')
      .select('user_id, display_name')
      .eq('clinic_id', idCheck.data)
      .eq('role', 'dentist')
      .order('user_id', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const dentists = (data ?? []).map((row) => ({
      id: row.user_id,
      display_name: row.display_name ?? null,
    }))

    return NextResponse.json({ data: dentists })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load dentists.' },
      { status: 500 }
    )
  }
}
