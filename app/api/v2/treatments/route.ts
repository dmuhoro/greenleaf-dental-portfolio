/**
 * GET /api/v2/treatments?appointment_id=
 * POST /api/v2/treatments
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const createSchema = z.object({
  appointment_id: z.string().uuid(),
  procedure_type: z.string().min(1),
  tooth_number: z.string().max(20).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  cost: z.number().min(0).default(0),
})

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const appointmentId = request.nextUrl.searchParams.get('appointment_id')
    if (!appointmentId) {
      return NextResponse.json({ error: 'appointment_id required.' }, { status: 400 })
    }

    const { data: apt } = await staff.supabase
      .from('appointments')
      .select('clinic_id')
      .eq('id', appointmentId)
      .single()

    if (!apt || apt.clinic_id !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Appointment not found.' }, { status: 404 })
    }

    const { data, error } = await staff.supabase
      .from('treatments')
      .select('*')
      .eq('appointment_id', appointmentId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load treatments.' },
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

    const { data: apt } = await staff.supabase
      .from('appointments')
      .select('clinic_id')
      .eq('id', parsed.data.appointment_id)
      .single()

    if (!apt || apt.clinic_id !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Appointment not found.' }, { status: 404 })
    }

    const { data, error } = await staff.supabase
      .from('treatments')
      .insert([{
        appointment_id: parsed.data.appointment_id,
        procedure_type: parsed.data.procedure_type,
        tooth_number: parsed.data.tooth_number || null,
        notes: parsed.data.notes || null,
        cost: parsed.data.cost,
      }])
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create treatment.' },
      { status: 500 }
    )
  }
}
