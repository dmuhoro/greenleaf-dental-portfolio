/**
 * GET /api/v2/invoices?patient_id=&status=
 * POST /api/v2/invoices
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const createSchema = z.object({
  clinic_id: z.string().uuid(),
  patient_id: z.string().uuid(),
  appointment_id: z.string().uuid().nullable().optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  items: z.array(z.object({
    description: z.string().min(1),
    quantity: z.number().min(0.01).default(1),
    unit_amount: z.number().min(0).default(0),
    treatment_id: z.string().uuid().optional().nullable(),
  })).optional(),
})

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const clinicId = request.nextUrl.searchParams.get('clinic_id') || staff.profile.clinic_id
    const patientId = request.nextUrl.searchParams.get('patient_id')
    const status = request.nextUrl.searchParams.get('status')

    if (clinicId !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    let query = staff.supabase
      .from('invoices')
      .select('*')
      .eq('clinic_id', clinicId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(100)

    if (patientId) query = query.eq('patient_id', patientId)
    if (status) query = query.eq('status', status)

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load invoices.' },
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

    const totalAmount = (input.items ?? []).reduce(
      (sum, i) => sum + i.quantity * i.unit_amount,
      0
    )

    const { data: invoice, error: invError } = await staff.supabase
      .from('invoices')
      .insert([{
        clinic_id: input.clinic_id,
        patient_id: input.patient_id,
        appointment_id: input.appointment_id || null,
        total_amount: totalAmount,
        due_date: input.due_date || null,
        status: totalAmount === 0 ? 'paid' : 'unpaid',
      }])
      .select('*')
      .single()

    if (invError) {
      return NextResponse.json({ error: invError.message }, { status: 400 })
    }

    if ((input.items ?? []).length > 0) {
      for (const item of input.items!) {
        await staff.supabase.from('invoice_items').insert([{
          invoice_id: invoice.id,
          treatment_id: item.treatment_id || null,
          description: item.description,
          quantity: item.quantity,
          unit_amount: item.unit_amount,
        }])
      }
    }

    const { data: updated } = await staff.supabase
      .from('invoices')
      .select('*')
      .eq('id', invoice.id)
      .single()

    return NextResponse.json({ data: updated ?? invoice }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create invoice.' },
      { status: 500 }
    )
  }
}
