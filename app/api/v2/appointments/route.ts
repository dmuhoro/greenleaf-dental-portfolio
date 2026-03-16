/**
 * Appointments API (v2) - uses appointments table.
 * GET: list appointments (filter by date, dentist)
 * POST: create appointment (prevents double booking)
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const createSchema = z.object({
  clinic_id: z.string().uuid(),
  patient_id: z.string().uuid().nullable(),
  dentist_id: z.string().uuid(),
  start_time: z.string().datetime(),
  end_time: z.string().datetime(),
  appointment_type: z.string().min(1).default('checkup'),
  notes: z.string().max(500).optional(),
  source: z.enum(['web', 'reception']).default('reception'),
})

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const clinicId = request.nextUrl.searchParams.get('clinic_id') || staff.profile.clinic_id
    const dentistId = request.nextUrl.searchParams.get('dentist_id')
    const date = request.nextUrl.searchParams.get('date')
    const from = request.nextUrl.searchParams.get('from')
    const to = request.nextUrl.searchParams.get('to')

    if (clinicId !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    let query = staff.supabase
      .from('appointments')
      .select('*')
      .eq('clinic_id', clinicId)
      .is('deleted_at', null)
      .order('start_time', { ascending: true })
      .limit(100)

    if (dentistId) query = query.eq('dentist_id', dentistId)
    if (date) {
      const dayStart = `${date}T00:00:00.000Z`
      const dayEnd = `${date}T23:59:59.999Z`
      query = query.gte('start_time', dayStart).lte('start_time', dayEnd)
    } else if (from && to) {
      query = query.gte('start_time', from).lte('start_time', to)
    }

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load appointments.' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const parsed = createSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const input = parsed.data

    if (input.clinic_id !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    const start = new Date(input.start_time)
    if (start < new Date()) {
      return NextResponse.json({ error: 'Cannot book appointment in the past.' }, { status: 400 })
    }

    const { data, error } = await staff.supabase
      .from('appointments')
      .insert([{
        clinic_id: input.clinic_id,
        patient_id: input.patient_id,
        dentist_id: input.dentist_id,
        start_time: input.start_time,
        end_time: input.end_time,
        appointment_type: input.appointment_type,
        notes: input.notes || null,
        source: input.source,
        status: 'scheduled',
      }])
      .select('*')
      .single()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'This slot is already booked. Choose another.' },
          { status: 409 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create appointment.' },
      { status: 500 }
    )
  }
}
