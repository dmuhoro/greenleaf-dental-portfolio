import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const updateSchema = z.object({
  display_name: z.string().trim().min(2).max(100),
})

export async function PATCH(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const parsed = updateSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const { data, error } = await staff.supabase
      .from('staff_profiles')
      .update({ display_name: parsed.data.display_name })
      .eq('user_id', staff.userId)
      .select('user_id, display_name')

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const row = Array.isArray(data) ? data[0] : data
    return NextResponse.json({ data: row ?? null })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update profile.' },
      { status: 500 }
    )
  }
}
