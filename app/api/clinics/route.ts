import { NextResponse } from 'next/server'

import { getSupabaseClient } from '@/app/lib/supabase'

/**
 * GET /api/clinics
 * Public: list all clinics for web booking clinic selector.
 * No auth required.
 */
export async function GET() {
  try {
    const supabase = getSupabaseClient()

    const { data, error } = await supabase
      .from('clinics')
      .select('id, name')
      .order('name', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load clinics.' },
      { status: 500 }
    )
  }
}
