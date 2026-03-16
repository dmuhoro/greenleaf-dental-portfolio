import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'
import { getSupabaseAdminClient } from '@/app/lib/supabase-admin'

const payloadSchema = z.object({
  amount: z.number().positive(),
  phone: z.string().min(8),
  account_reference: z.string().min(2).max(50),
  transaction_desc: z.string().min(2).max(100),
  lead_id: z.string().uuid().optional(),
  patient_id: z.string().uuid().optional(),
})

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

function normalizePhone(phone: string): string {
  const trimmed = phone.replace(/\s+/g, '')
  if (trimmed.startsWith('+')) return trimmed.slice(1)
  if (trimmed.startsWith('0')) return `254${trimmed.slice(1)}`
  return trimmed
}

function formatTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const yyyy = d.getFullYear()
  const mm = pad(d.getMonth() + 1)
  const dd = pad(d.getDate())
  const hh = pad(d.getHours())
  const mi = pad(d.getMinutes())
  const ss = pad(d.getSeconds())
  return `${yyyy}${mm}${dd}${hh}${mi}${ss}`
}

async function getAccessToken(baseUrl: string) {
  const key = requireEnv('MPESA_CONSUMER_KEY')
  const secret = requireEnv('MPESA_CONSUMER_SECRET')

  const auth = Buffer.from(`${key}:${secret}`).toString('base64')
  const res = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Failed to get access token: ${res.status} ${text}`)
  }

  const data = (await res.json()) as { access_token?: string }
  if (!data.access_token) {
    throw new Error('Missing access_token from M-Pesa response.')
  }
  return data.access_token
}

/**
 * POST /api/payments/stkpush
 * Staff-only: initiates STK push and records a pending request.
 */
export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const parsed = payloadSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const baseUrl = process.env.MPESA_BASE_URL ?? 'https://sandbox.safaricom.co.ke'
    const shortcode = requireEnv('MPESA_SHORTCODE')
    const passkey = requireEnv('MPESA_PASSKEY')
    const callbackUrl = requireEnv('MPESA_CALLBACK_URL')
    const transactionType = process.env.MPESA_TRANSACTION_TYPE ?? 'CustomerPayBillOnline'

    const phone = normalizePhone(parsed.data.phone)
    const timestamp = formatTimestamp()
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64')

    const accessToken = await getAccessToken(baseUrl)

    const requestPayload = {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: transactionType,
      Amount: Math.round(parsed.data.amount),
      PartyA: phone,
      PartyB: shortcode,
      PhoneNumber: phone,
      CallBackURL: callbackUrl,
      AccountReference: parsed.data.account_reference,
      TransactionDesc: parsed.data.transaction_desc,
    }

    const res = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestPayload),
    })

    const responseBody = await res.json().catch(() => ({}))
    if (!res.ok) {
      return NextResponse.json({ error: responseBody }, { status: 400 })
    }

    const supabase = getSupabaseAdminClient()
    await supabase.from('mpesa_stk_push_requests').insert([
      {
        clinic_id: staff.profile.clinic_id,
        lead_id: parsed.data.lead_id ?? null,
        patient_id: parsed.data.patient_id ?? null,
        amount: parsed.data.amount,
        phone,
        account_reference: parsed.data.account_reference,
        transaction_desc: parsed.data.transaction_desc,
        merchant_request_id: responseBody.MerchantRequestID ?? null,
        checkout_request_id: responseBody.CheckoutRequestID ?? null,
        status: 'pending',
        raw_response: responseBody,
      },
    ])

    return NextResponse.json({ data: responseBody })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to initiate STK push.' },
      { status: 500 }
    )
  }
}

