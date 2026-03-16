'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'
import { getApiErrorMessage } from '@/app/lib/api-errors'

type StaffRole = 'owner' | 'dentist' | 'reception'

type Treatment = {
  id: string
  appointment_id: string
  procedure_type: string
  tooth_number: string | null
  notes: string | null
  cost: number
  created_at: string
}

export default function TreatmentsPage() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [appointmentId, setAppointmentId] = useState('')
  const [treatments, setTreatments] = useState<Treatment[]>([])

  const [form, setForm] = useState({
    appointment_id: '',
    procedure_type: '',
    tooth_number: '',
    notes: '',
    cost: '',
  })

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    if (!mounted) return
    const checkStaff = async () => {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/treatments')
        return
      }

      const { data: profile } = await supabase
        .from('staff_profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .single()

      const role = (profile?.role ?? null) as StaffRole | null
      if (role === 'reception') {
        router.replace('/dashboard')
        return
      }
      setAuthReady(true)
    }
    checkStaff()
  }, [mounted, router])

  async function loadTreatments(id: string) {
    if (!authReady) return
    if (!id) return
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/treatments')
        return
      }

      const res = await fetch(`/api/v2/treatments?appointment_id=${encodeURIComponent(id)}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(getApiErrorMessage(payload, 'Failed to load treatments.'))
      setTreatments((payload.data ?? []) as Treatment[])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load treatments.')
    } finally {
      setLoading(false)
    }
  }

  async function createTreatment(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      if (!authReady) {
        setSaving(false)
        return
      }
      const cost = Number(form.cost || 0)
      const res = await fetch('/api/v2/treatments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${(await getBrowserSupabaseClient().auth.getSession()).data.session?.access_token ?? ''}`,
        },
        body: JSON.stringify({
          appointment_id: form.appointment_id,
          procedure_type: form.procedure_type,
          tooth_number: form.tooth_number || null,
          notes: form.notes || null,
          cost,
        }),
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(getApiErrorMessage(payload, 'Failed to create treatment.'))
      setSuccess('Treatment saved.')
      setForm({ appointment_id: form.appointment_id, procedure_type: '', tooth_number: '', notes: '', cost: '' })
      await loadTreatments(form.appointment_id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create treatment.')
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
            <h1 className="text-2xl font-bold text-gray-900">Treatments</h1>
            <p className="mt-1 text-sm text-gray-600">Log procedures performed for an appointment.</p>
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
            <h2 className="text-lg font-semibold text-gray-900">Add Treatment</h2>
            <form onSubmit={createTreatment} className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700">Appointment ID</label>
                <input
                  value={form.appointment_id}
                  onChange={(e) => {
                    const value = e.target.value
                    setForm((c) => ({ ...c, appointment_id: value }))
                    if (!appointmentId) setAppointmentId(value)
                  }}
                  required
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Procedure</label>
                <input
                  value={form.procedure_type}
                  onChange={(e) => setForm((c) => ({ ...c, procedure_type: e.target.value }))}
                  required
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Tooth (optional)</label>
                <input
                  value={form.tooth_number}
                  onChange={(e) => setForm((c) => ({ ...c, tooth_number: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Cost (KES)</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.cost}
                  onChange={(e) => setForm((c) => ({ ...c, cost: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((c) => ({ ...c, notes: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                  rows={3}
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save treatment'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-gray-900">Treatments for Appointment</h2>
              <button
                type="button"
                onClick={() => loadTreatments(appointmentId)}
                className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Load
              </button>
            </div>
            <div className="mt-3">
              <input
                value={appointmentId}
                onChange={(e) => setAppointmentId(e.target.value)}
                placeholder="Appointment ID"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder:text-gray-500"
              />
            </div>

            {loading ? <p className="mt-4 text-sm text-gray-600">Loading...</p> : null}
            {!loading && treatments.length === 0 ? (
              <p className="mt-4 text-sm text-gray-600">No treatments recorded yet.</p>
            ) : null}
            <div className="mt-4 space-y-2">
              {treatments.map((t) => (
                <div key={t.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-gray-900">{t.procedure_type}</span>
                    <span className="text-xs text-gray-600">
                      {new Date(t.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-gray-600">
                    Tooth: {t.tooth_number || '—'} • Cost: {t.cost}
                  </div>
                  {t.notes ? <p className="mt-2 text-xs text-gray-700">{t.notes}</p> : null}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
