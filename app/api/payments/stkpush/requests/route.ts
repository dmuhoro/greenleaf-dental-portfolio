import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const querySchema = z.object({
  limit: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 20))
    .refine((n) => Number.isFinite(n) && n > 0 && n <= 200, 'limit must be 1-200')
    .optional(),
})

/**
 * GET /api/payments/stkpush/requests
 * Clinic-scoped recent STK push requests.
 */
export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const parsed = querySchema.safeParse({
      limit: request.nextUrl.searchParams.get('limit') ?? undefined,
    })
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const limit = parsed.data.limit ?? 20
    const clinicId = staff.profile.clinic_id

    const { data, error } = await staff.supabase
      .from('mpesa_stk_push_requests')
      .select('id, amount, phone, status, result_code, result_desc, mpesa_receipt_number, created_at')
      .eq('clinic_id', clinicId)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load STK requests.' },
      { status: 500 }
    )
  }
}

