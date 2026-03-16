/**
 * GET /api/v2/payments?invoice_id=
 * POST /api/v2/payments
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const createSchema = z.object({
  invoice_id: z.string().uuid(),
  amount: z.number().positive(),
  payment_method: z.enum(['cash', 'card', 'bank_transfer', 'insurance', 'other']),
  payment_date: z.string().datetime().optional(),
  reference: z.string().max(100).optional().nullable(),
})

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const invoiceId = request.nextUrl.searchParams.get('invoice_id')
    if (!invoiceId) {
      return NextResponse.json({ error: 'invoice_id required.' }, { status: 400 })
    }

    const { data: inv } = await staff.supabase
      .from('invoices')
      .select('clinic_id')
      .eq('id', invoiceId)
      .single()

    if (!inv || inv.clinic_id !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })
    }

    const { data, error } = await staff.supabase
      .from('payments')
      .select('*')
      .eq('invoice_id', invoiceId)
      .order('payment_date', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load payments.' },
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

    const { data: inv } = await staff.supabase
      .from('invoices')
      .select('clinic_id')
      .eq('id', parsed.data.invoice_id)
      .single()

    if (!inv || inv.clinic_id !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })
    }

    const { data, error } = await staff.supabase
      .from('payments')
      .insert([{
        invoice_id: parsed.data.invoice_id,
        amount: parsed.data.amount,
        payment_method: parsed.data.payment_method,
        payment_date: parsed.data.payment_date || new Date().toISOString(),
        reference: parsed.data.reference || null,
      }])
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create payment.' },
      { status: 500 }
    )
  }
}
