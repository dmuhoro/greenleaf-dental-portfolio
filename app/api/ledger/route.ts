import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const querySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

const createSchema = z.object({
  amount: z.number().positive(),
  method: z.enum(['cash', 'mpesa', 'card', 'bank_transfer', 'other']),
  lead_id: z.string().uuid().optional(),
  patient_id: z.string().uuid().optional(),
  paid_at: z.string().datetime().optional(),
})

/**
 * GET /api/ledger
 * Returns daily revenue total + recent payments for the clinic.
 */
export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const parsed = querySchema.safeParse({
      date: request.nextUrl.searchParams.get('date') ?? undefined,
    })
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const clinicId = staff.profile.clinic_id
    const dateStr = parsed.data.date ?? new Date().toISOString().slice(0, 10)
    const dayStart = `${dateStr}T00:00:00.000Z`
    const dayEnd = `${dateStr}T23:59:59.999Z`

    const { data: payments, error } = await staff.supabase
      .from('payments')
      .select('id, amount, method, paid_at, lead_id, patient_id')
      .eq('clinic_id', clinicId)
      .gte('paid_at', dayStart)
      .lte('paid_at', dayEnd)
      .order('paid_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const total = (payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0)

    return NextResponse.json({
      clinic_id: clinicId,
      date: dateStr,
      total,
      payments: payments ?? [],
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load ledger.' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/ledger
 * Record a payment for the clinic (cash/card/etc).
 */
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

    const clinicId = staff.profile.clinic_id
    const paidAt = parsed.data.paid_at ?? new Date().toISOString()

    const { data, error } = await staff.supabase
      .from('payments')
      .insert([
        {
          clinic_id: clinicId,
          lead_id: parsed.data.lead_id ?? null,
          patient_id: parsed.data.patient_id ?? null,
          amount: parsed.data.amount,
          method: parsed.data.method,
          paid_at: paidAt,
        },
      ])
      .select('id, amount, method, paid_at, lead_id, patient_id')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to record payment.' },
      { status: 500 }
    )
  }
}
