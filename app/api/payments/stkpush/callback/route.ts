import { NextRequest, NextResponse } from 'next/server'

import { getSupabaseAdminClient } from '@/app/lib/supabase-admin'

type CallbackMetadataItem = {
  Name: string
  Value?: string | number
}

type StkCallback = {
  MerchantRequestID: string
  CheckoutRequestID: string
  ResultCode: number
  ResultDesc: string
  CallbackMetadata?: {
    Item: CallbackMetadataItem[]
  }
}

type CallbackBody = {
  Body?: {
    stkCallback?: StkCallback
  }
}

function getMetaValue(items: CallbackMetadataItem[] | undefined, name: string) {
  if (!items) return null
  const item = items.find((i) => i.Name === name)
  if (!item || item.Value === undefined) return null
  return item.Value
}

function isAuthorizedCallback(request: NextRequest) {
  const expected = process.env.MPESA_CALLBACK_SECRET
  if (!expected) return true
  const header = request.headers.get('x-callback-secret')
  if (header && header === expected) return true
  const querySecret = request.nextUrl.searchParams.get('secret')
  if (querySecret && querySecret === expected) return true
  return false
}

/**
 * POST /api/payments/stkpush/callback
 * Handles Safaricom STK Push callback and records ledger entry on success.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isAuthorizedCallback(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const payload = (await request.json()) as CallbackBody
    const callback = payload?.Body?.stkCallback
    if (!callback) {
      return NextResponse.json({ error: 'Missing stkCallback.' }, { status: 400 })
    }

    const supabase = getSupabaseAdminClient()
    const meta = callback.CallbackMetadata?.Item
    const amount = Number(getMetaValue(meta, 'Amount') ?? 0)
    const receipt = String(getMetaValue(meta, 'MpesaReceiptNumber') ?? '')

    const updatePayload = {
      result_code: callback.ResultCode,
      result_desc: callback.ResultDesc,
      mpesa_receipt_number: receipt || null,
      status: callback.ResultCode === 0 ? 'success' : 'failed',
      raw_response: payload,
    }

    const { data: requestRow } = await supabase
      .from('mpesa_stk_push_requests')
      .update(updatePayload)
      .eq('checkout_request_id', callback.CheckoutRequestID)
      .select('id, clinic_id, lead_id, patient_id, amount, phone')
      .single()

    if (callback.ResultCode === 0 && requestRow) {
      await supabase.from('payments').insert([
        {
          clinic_id: requestRow.clinic_id,
          lead_id: requestRow.lead_id,
          patient_id: requestRow.patient_id,
          amount: amount || requestRow.amount,
          method: 'mpesa',
          paid_at: new Date().toISOString(),
        },
      ])
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to process callback.' },
      { status: 500 }
    )
  }
}

