"use client"

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'
import { getApiErrorMessage } from '@/app/lib/api-errors'

type StaffRole = 'owner' | 'dentist' | 'reception'

type Invoice = {
  id: string
  patient_id: string
  appointment_id: string | null
  total_amount: number
  status: string
  due_date: string | null
  created_at: string
}

export default function InvoicesPage() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [clinicId, setClinicId] = useState('')

  const [filters, setFilters] = useState({
    patient_id: '',
    status: '',
  })

  const [form, setForm] = useState({
    patient_id: '',
    appointment_id: '',
    due_date: '',
    description: '',
    quantity: '1',
    unit_amount: '',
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
        router.replace('/login?next=/dashboard/invoices')
        return
      }

      const { data: profile } = await supabase
        .from('staff_profiles')
        .select('role, clinic_id')
        .eq('user_id', session.user.id)
        .single()

      const role = (profile?.role ?? null) as StaffRole | null
      if (role !== 'owner') {
        router.replace('/dashboard')
        return
      }
      setClinicId(profile?.clinic_id ?? '')
      setAuthReady(true)
    }
    checkOwner()
  }, [mounted, router])

  async function loadInvoices() {
    if (!authReady) return
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/invoices')
        return
      }

      const params = new URLSearchParams()
      if (filters.patient_id) params.set('patient_id', filters.patient_id)
      if (filters.status) params.set('status', filters.status)

      const res = await fetch(`/api/v2/invoices?${params.toString()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(getApiErrorMessage(payload, 'Failed to load invoices.'))
      setInvoices((payload.data ?? []) as Invoice[])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load invoices.')
    } finally {
      setLoading(false)
    }
  }

  async function createInvoice(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      if (!authReady) {
        setSaving(false)
        return
      }
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/invoices')
        return
      }

      const quantity = Number(form.quantity || 1)
      const unitAmount = Number(form.unit_amount || 0)

      if (!clinicId) {
        throw new Error('Missing clinic ID. Refresh and try again.')
      }

      const res = await fetch('/api/v2/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          clinic_id: clinicId,
          patient_id: form.patient_id,
          appointment_id: form.appointment_id || null,
          due_date: form.due_date || null,
          items: form.description
            ? [
                {
                  description: form.description,
                  quantity,
                  unit_amount: unitAmount,
                },
              ]
            : [],
        }),
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(getApiErrorMessage(payload, 'Failed to create invoice.'))
      setSuccess('Invoice created.')
      setForm({
        patient_id: '',
        appointment_id: '',
        due_date: '',
        description: '',
        quantity: '1',
        unit_amount: '',
      })
      await loadInvoices()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create invoice.')
    } finally {
      setSaving(false)
    }
  }

  if (!mounted) return null

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto w-full max-w-6xl px-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Invoices</h1>
            <p className="mt-1 text-sm text-gray-600">Create and track invoices for patients.</p>
          </div>
          <button
            type="button"
            onClick={() => router.push('/dashboard')}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Back
          </button>
        </div>

        {error ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        ) : null}
        {success ? (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {success}
          </div>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[360px_1fr]">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Create Invoice</h2>
            <form onSubmit={createInvoice} className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700">Patient ID</label>
                <input
                  value={form.patient_id}
                  onChange={(e) => setForm((c) => ({ ...c, patient_id: e.target.value }))}
                  required
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Appointment ID (optional)</label>
                <input
                  value={form.appointment_id}
                  onChange={(e) => setForm((c) => ({ ...c, appointment_id: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Due date (optional)</label>
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm((c) => ({ ...c, due_date: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Line item description</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Qty</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={form.quantity}
                    onChange={(e) => setForm((c) => ({ ...c, quantity: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Unit amount</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.unit_amount}
                    onChange={(e) => setForm((c) => ({ ...c, unit_amount: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Create invoice'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-gray-900">Invoices</h2>
              <button
                type="button"
                onClick={() => loadInvoices()}
                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Load
              </button>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <input
                value={filters.patient_id}
                onChange={(e) => setFilters((c) => ({ ...c, patient_id: e.target.value }))}
                placeholder="Patient ID"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500"
              />
              <input
                value={filters.status}
                onChange={(e) => setFilters((c) => ({ ...c, status: e.target.value }))}
                placeholder="Status (unpaid/paid)"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500"
              />
            </div>

            {loading ? <p className="mt-4 text-sm text-gray-600">Loading...</p> : null}
            {!loading && invoices.length === 0 ? (
              <p className="mt-4 text-sm text-gray-600">No invoices yet.</p>
            ) : null}
            <div className="mt-4 space-y-2">
              {invoices.map((inv) => (
                <div key={inv.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-gray-900">Invoice {inv.id.slice(0, 8)}</span>
                    <span className="text-xs text-gray-600">{new Date(inv.created_at).toLocaleString()}</span>
                  </div>
                  <div className="mt-1 text-xs text-gray-600">
                    Patient: {inv.patient_id} • Amount: {inv.total_amount} • Status: {inv.status}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
