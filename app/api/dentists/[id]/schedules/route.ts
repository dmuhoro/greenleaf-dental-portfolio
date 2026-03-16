import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff, requireRole } from '@/app/lib/auth'

const dayOfWeekSchema = z.number().int().min(0).max(6)
const timeSchema = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Time must be HH:MM or HH:MM:SS')

const createScheduleSchema = z.object({
  dentist_id: z.string().uuid(),
  clinic_id: z.string().uuid(),
  day_of_week: dayOfWeekSchema,
  start_time: timeSchema,
  end_time: timeSchema,
  slot_duration_minutes: z.number().int().min(15).max(120).optional(),
})

/**
 * GET /api/dentists/[id]/schedules?clinic_id=
 * List schedules for a dentist at a clinic.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    const clinicId = request.nextUrl.searchParams.get('clinic_id') || staff.profile.clinic_id

    if (clinicId !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    const { data, error } = await staff.supabase
      .from('dentist_schedules')
      .select('*')
      .eq('dentist_id', id)
      .eq('clinic_id', clinicId)
      .order('day_of_week', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load schedules.' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/dentists/[id]/schedules
 * Add a schedule block for a dentist (owner or the dentist themselves).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const { id } = await params
    if (!requireRole(staff, ['owner', 'dentist'])) {
      return NextResponse.json({ error: 'Insufficient permissions.' }, { status: 403 })
    }
    if (staff.profile.role === 'dentist' && staff.userId !== id) {
      return NextResponse.json({ error: 'Dentists can only edit their own schedule.' }, { status: 403 })
    }
    const body = await request.json()
    const parsed = createScheduleSchema.safeParse({ ...body, dentist_id: id })

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      )
    }

    const { clinic_id, day_of_week, start_time, end_time, slot_duration_minutes } = parsed.data

    if (clinic_id !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    const { data, error } = await staff.supabase
      .from('dentist_schedules')
      .insert([{
        dentist_id: id,
        clinic_id,
        day_of_week,
        start_time: start_time.length === 5 ? `${start_time}:00` : start_time,
        end_time: end_time.length === 5 ? `${end_time}:00` : end_time,
        slot_duration_minutes: slot_duration_minutes ?? 30,
      }])
      .select('*')
      .single()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'A schedule already exists for this dentist on this day.' },
          { status: 409 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create schedule.' },
      { status: 500 }
    )
  }
}
