'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'
import { getApiErrorMessage } from '@/app/lib/api-errors'

type StaffRole = 'owner' | 'dentist' | 'reception'

type Payment = {
  id: string
  amount: number
  method: string
  paid_at: string
  lead_id: string | null
  patient_id: string | null
}

type StkRequest = {
  id: string
  amount: number
  phone: string
  status: 'pending' | 'success' | 'failed'
  result_code: number | null
  result_desc: string | null
  mpesa_receipt_number: string | null
  created_at: string
}

function fmtAmount(amount: number) {
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES' }).format(amount)
}

export default function LedgerPage() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [total, setTotal] = useState(0)
  const [payments, setPayments] = useState<Payment[]>([])
  const [stkRequests, setStkRequests] = useState<StkRequest[]>([])

  const [form, setForm] = useState({
    amount: '',
    method: 'cash',
  })

  const [stkForm, setStkForm] = useState({
    phone: '',
    amount: '',
    account_reference: 'Dental Visit',
    transaction_desc: 'Dental payment',
  })

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    if (!mounted) return
    const checkOwner = async () => {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/ledger')
        return
      }

      const { data: profile } = await supabase
        .from('staff_profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .limit(1)
        .maybeSingle()

      const role = (profile?.role ?? null) as StaffRole | null
      if (role !== 'owner') {
        router.replace('/dashboard')
        return
      }

      setAuthReady(true)
    }
    checkOwner()
  }, [mounted, router])

  async function loadLedger() {
    setLoading(true)
    setError('')
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/ledger')
        return
      }

      const res = await fetch(`/api/ledger?date=${encodeURIComponent(date)}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/dashboard/ledger')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to load ledger.'))
      }

      setTotal(payload.total ?? 0)
      setPayments((payload.payments ?? []) as Payment[])

      const stkRes = await fetch('/api/payments/stkpush/requests?limit=10', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const stkPayload = await stkRes.json()
      if (!stkRes.ok) {
        if (stkRes.status === 401) {
          router.replace('/login?next=/dashboard/ledger')
          return
        }
        throw new Error(getApiErrorMessage(stkPayload, 'Failed to load STK requests.'))
      }
      setStkRequests((stkPayload.data ?? []) as StkRequest[])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load ledger.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authReady) return
    loadLedger()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, date])

  async function recordPayment(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSuccess('')
    try {
      const amount = Number(form.amount)
      if (!Number.isFinite(amount) || amount <= 0) {
        setError('Enter a valid amount.')
        return
      }

      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/ledger')
        return
      }

      const res = await fetch('/api/ledger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ amount, method: form.method }),
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/dashboard/ledger')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to record payment.'))
      }

      setSuccess('Payment recorded.')
      setForm({ amount: '', method: form.method })
      await loadLedger()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to record payment.')
    }
  }

  async function sendStkPush(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSuccess('')
    try {
      const amount = Number(stkForm.amount)
      if (!Number.isFinite(amount) || amount <= 0) {
        setError('Enter a valid STK amount.')
        return
      }
      if (!stkForm.phone.trim()) {
        setError('Phone number is required for STK push.')
        return
      }

      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/ledger')
        return
      }

      const res = await fetch('/api/payments/stkpush', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          amount,
          phone: stkForm.phone,
          account_reference: stkForm.account_reference || 'Dental Visit',
          transaction_desc: stkForm.transaction_desc || 'Dental payment',
        }),
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/dashboard/ledger')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to initiate STK push.'))
      }

      setSuccess('STK push sent. Awaiting confirmation.')
      setStkForm((c) => ({ ...c, amount: '' }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send STK push.')
    }
  }

  if (!mounted) return null

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto w-full max-w-6xl px-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Daily Ledger</h1>
            <p className="mt-1 text-sm text-gray-600">Record payments and see daily revenue.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Back
            </button>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        ) : null}
        {success ? (
          <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{success}</div>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Record Payment</h2>
            <form onSubmit={recordPayment} className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700">Amount (KES)</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  placeholder="0"
                  value={form.amount}
                  onChange={(e) => setForm((c) => ({ ...c, amount: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder:text-gray-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Method</label>
                <select
                  value={form.method}
                  onChange={(e) => setForm((c) => ({ ...c, method: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                >
                  <option value="cash">Cash</option>
                  <option value="mpesa">M-Pesa</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
              >
                Save payment
              </button>
            </form>

            <div className="mt-6 border-t border-gray-200 pt-5">
              <h3 className="text-sm font-semibold text-gray-900">M-Pesa STK Push</h3>
              <form onSubmit={sendStkPush} className="mt-3 space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Phone</label>
                  <input
                    value={stkForm.phone}
                    onChange={(e) => setStkForm((c) => ({ ...c, phone: e.target.value }))}
                    placeholder="07xx xxx xxx"
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder:text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Amount (KES)</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    placeholder="0"
                    value={stkForm.amount}
                    onChange={(e) => setStkForm((c) => ({ ...c, amount: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder:text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Account reference</label>
                  <input
                    value={stkForm.account_reference}
                    onChange={(e) => setStkForm((c) => ({ ...c, account_reference: e.target.value }))}
                    placeholder="Dental Visit"
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder:text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Description</label>
                  <input
                    value={stkForm.transaction_desc}
                    onChange={(e) => setStkForm((c) => ({ ...c, transaction_desc: e.target.value }))}
                    placeholder="Dental payment"
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder:text-gray-500"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Send STK Push
                </button>
              </form>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Payments</h2>
                <p className="text-sm text-gray-600">Total for {date}: {fmtAmount(total)}</p>
              </div>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              />
            </div>

            {loading ? <p className="mt-4 text-sm text-gray-600">Loading…</p> : null}

            <div className="mt-4 space-y-2">
              {payments.length === 0 ? (
                <p className="text-sm text-gray-600">No payments recorded for this date.</p>
              ) : (
                payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border border-gray-200 p-3 text-sm">
                    <div>
                      <div className="font-semibold text-gray-900">{fmtAmount(Number(p.amount))}</div>
                      <div className="text-xs text-gray-600">{p.method} • {new Date(p.paid_at).toLocaleTimeString()}</div>
                    </div>
                    <div className="text-xs text-gray-500">{new Date(p.paid_at).toLocaleDateString()}</div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-6 border-t border-gray-200 pt-5">
              <h3 className="text-sm font-semibold text-gray-900">Recent STK Push</h3>
              <div className="mt-3 space-y-2">
                {stkRequests.length === 0 ? (
                  <p className="text-sm text-gray-600">No STK requests yet.</p>
                ) : (
                  stkRequests.map((r) => (
                    <div key={r.id} className="rounded-lg border border-gray-200 p-3 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-gray-900">{fmtAmount(Number(r.amount))}</span>
                        <span className={`text-xs font-semibold ${r.status === 'success' ? 'text-green-700' : r.status === 'failed' ? 'text-red-700' : 'text-gray-600'}`}>
                          {r.status}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-gray-600">{r.phone} • {new Date(r.created_at).toLocaleTimeString()}</div>
                      {r.mpesa_receipt_number ? (
                        <div className="mt-1 text-xs text-gray-600">Receipt: {r.mpesa_receipt_number}</div>
                      ) : null}
                      {r.result_desc ? (
                        <div className="mt-1 text-xs text-gray-500">{r.result_desc}</div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
