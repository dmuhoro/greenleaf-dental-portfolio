'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'
import { getApiErrorMessage } from '@/app/lib/api-errors'

type LeadStatus = 'new' | 'contacted' | 'scheduled' | 'arrived' | 'no_show' | 'cancelled' | 'completed'

type ScheduledLead = {
  id: string
  full_name: string
  phone: string
  service: string
  status: LeadStatus | null
  notes: string | null
  dentist_id: string | null
  slot_start: string | null
  slot_end: string | null
  created_at: string
  paid_total?: number
}

type DentistOption = { id: string; label: string }
type SlotOption = { slot_start: string; slot_end: string }

function formatTime(iso: string) {
  const d = new Date(iso)
  // Use UTC to keep times consistent with slot generation (which currently uses `Z`).
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
}

export default function SchedulePage() {
  const router = useRouter()
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [items, setItems] = useState<ScheduledLead[]>([])
  const [dentists, setDentists] = useState<DentistOption[]>([])
  const [selectedDentistId, setSelectedDentistId] = useState<string>('')
  const [clinicId, setClinicId] = useState<string>('')
  const [slots, setSlots] = useState<SlotOption[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [selectedSlotStart, setSelectedSlotStart] = useState<string>('')
  const [paymentModal, setPaymentModal] = useState<{
    open: boolean
    leadId: string
    leadName: string
  }>({ open: false, leadId: '', leadName: '' })
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'cash',
  })

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    service: 'General Checkup',
    notes: '',
    create_patient: true,
  })

  useEffect(() => {
    setAuthReady(true)
  }, [])

  async function getSessionOrRedirect() {
    const supabase = getBrowserSupabaseClient()
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) {
      router.replace('/login?next=/schedule')
      return null
    }
    return session
  }

  async function loadSchedule(silent = false) {
    if (!authReady) return
    if (!silent) setLoading(true)
    setError('')
    setSuccess('')

    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch(`/api/schedule?date=${encodeURIComponent(date)}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/schedule')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to load schedule.'))
      }

      if (payload.clinic_id && typeof payload.clinic_id === 'string') {
        setClinicId(payload.clinic_id)
      }
      setItems(payload.appointments ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load schedule.')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  async function loadDentists() {
    if (!authReady) return
    setError('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch('/api/dentists', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/schedule')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to load dentists.'))
      }
      const list = (payload.data ?? []) as DentistOption[]
      setDentists(list)
      if (!selectedDentistId && list.length > 0) {
        setSelectedDentistId(list[0].id)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dentists.')
    }
  }

  async function loadSlots(dentistId: string) {
    if (!authReady) return
    if (!dentistId) return
    setSlotsLoading(true)
    setError('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch(
        `/api/slots/available?dentist_id=${encodeURIComponent(dentistId)}&date=${encodeURIComponent(date)}${
          clinicId ? `&clinic_id=${encodeURIComponent(clinicId)}` : ''
        }`,
        {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${session.access_token}` },
        }
      )
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/schedule')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to load slots.'))
      }
      const list = (payload.data ?? []) as SlotOption[]
      setSlots(list)
      if (list.length > 0) {
        setSelectedSlotStart((current) => (current ? current : list[0].slot_start))
      } else {
        setSelectedSlotStart('')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load slots.')
    } finally {
      setSlotsLoading(false)
    }
  }

  useEffect(() => {
    if (!authReady) return
    loadDentists()
    loadSchedule()
    const id = setInterval(() => loadSchedule(true), 30_000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, date])

  useEffect(() => {
    if (!authReady) return
    if (!selectedDentistId) return
    loadSlots(selectedDentistId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, selectedDentistId, date, clinicId])

  async function updateStatus(id: string, status: LeadStatus) {
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch('/api/leads', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ id, status }),
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/schedule')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to update appointment.'))
      }

      setItems((current) => current.map((it) => (it.id === id ? payload.data : it)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update appointment.')
    } finally {
      setSaving(false)
    }
  }

  async function recordPayment(leadId: string, amount: number, method: string) {
    setError('')
    setSuccess('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch('/api/ledger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ amount, method, lead_id: leadId }),
      })
      const payload = await res.json()
      if (!res.ok) {
        throw new Error(getApiErrorMessage(payload, 'Failed to record payment.'))
      }
      setSuccess('Payment recorded.')
      await loadSchedule(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to record payment.')
    }
  }

  async function createAppointment(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')

    try {
      if (!selectedDentistId) {
        setError('Dentist is required.')
        return
      }
      if (!selectedSlotStart) {
        setError('An available slot is required.')
        return
      }

      const selectedSlot = slots.find((s) => s.slot_start === selectedSlotStart)
      if (!selectedSlot) {
        setError('Selected slot is no longer available. Refresh slots.')
        return
      }

      const slotStart = selectedSlot.slot_start
      const slotEnd = selectedSlot.slot_end

      const session = await getSessionOrRedirect()
      if (!session) return

      let patientId: string | null = null
      if (form.create_patient) {
        const patientRes = await fetch('/api/patients', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            full_name: form.full_name,
            phone: form.phone,
            email: '',
          }),
        })
        const patientPayload = await patientRes.json()
        if (!patientRes.ok) {
          throw new Error(patientPayload.error ?? 'Failed to create patient profile.')
        }
        patientId = patientPayload.data?.id ?? null
      }

      const payloadBody: Record<string, unknown> = {
        full_name: form.full_name,
        phone: form.phone,
        email: '',
        service: form.service,
        preferred_date: '',
        painLevel: 5,
        source: 'reception',
        status: 'scheduled',
        notes: form.notes,
        slot_start: slotStart,
        slot_end: slotEnd,
        dentist_id: selectedDentistId,
      }
      if (patientId) payloadBody.patient_id = patientId

      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(payloadBody),
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/schedule')
          return
        }
        throw new Error(getApiErrorMessage(payload, 'Failed to create appointment.'))
      }

      setForm((current) => ({ ...current, full_name: '', phone: '', notes: '' }))
      await loadSchedule(true)
      await loadSlots(selectedDentistId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create appointment.')
    } finally {
      setSaving(false)
    }
  }

  const sorted = useMemo(() => {
    return [...items].sort((a, b) => {
      const at = a.slot_start ? new Date(a.slot_start).getTime() : 0
      const bt = b.slot_start ? new Date(b.slot_start).getTime() : 0
      return at - bt
    })
  }, [items])

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto w-full max-w-7xl px-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Today’s Schedule</h1>
            <p className="mt-1 text-sm text-gray-600">
              Book appointments for today. Availability comes from the dentist’s weekly schedule (set in Availability).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-gray-700" htmlFor="date">
              Date
            </label>
            <input
              id="date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
            />
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        ) : null}
        {success ? (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {success}
          </div>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[380px_1fr]">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Schedule Appointment</h2>
            <p className="mt-1 text-sm text-gray-600">For the demo: create a scheduled slot instantly.</p>

            <form onSubmit={createAppointment} className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700">Dentist</label>
                <select
                  value={selectedDentistId}
                  onChange={(e) => setSelectedDentistId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                  required
                >
                  {dentists.length === 0 ? <option value="">No dentists found</option> : null}
                  {dentists.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Available slots ({date})</label>
                <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
                  {slotsLoading ? (
                    <p className="text-sm text-gray-600">Loading slots...</p>
                  ) : slots.length === 0 ? (
                    <p className="text-sm text-gray-600">No available slots. Add dentist schedules first.</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {slots.slice(0, 24).map((s) => {
                        const active = selectedSlotStart === s.slot_start
                        return (
                          <button
                            key={s.slot_start}
                            type="button"
                            onClick={() => setSelectedSlotStart(s.slot_start)}
                            className={`rounded-lg px-2 py-2 text-xs font-semibold ${
                              active
                                ? 'bg-teal-600 text-white'
                                : 'bg-white text-gray-800 hover:bg-gray-100'
                            }`}
                          >
                            {formatTime(s.slot_start)}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
                {slots.length > 24 ? (
                  <p className="mt-2 text-xs text-gray-500">
                    Showing first 24 slots. Narrow schedules or add paging when needed.
                  </p>
                ) : null}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Full name</label>
                <input
                  value={form.full_name}
                  onChange={(e) => setForm((c) => ({ ...c, full_name: e.target.value }))}
                  required
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm((c) => ({ ...c, phone: e.target.value }))}
                  required
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">Service</label>
                <input
                  value={form.service}
                  onChange={(e) => setForm((c) => ({ ...c, service: e.target.value }))}
                  required
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={form.create_patient}
                  onChange={(e) => setForm((c) => ({ ...c, create_patient: e.target.checked }))}
                />
                Create patient profile and link it
              </label>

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
                {saving ? 'Saving...' : 'Create scheduled slot'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-gray-900">Schedule</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => router.push('/dashboard/ledger')}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Open Ledger
                </button>
                <button
                  type="button"
                  onClick={() => loadSchedule()}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Refresh
                </button>
              </div>
            </div>

            {loading ? <p className="mt-4 text-sm text-gray-600">Loading...</p> : null}

            {!loading && sorted.length === 0 ? (
              <p className="mt-4 text-sm text-gray-600">No scheduled items for this day.</p>
            ) : null}

            <div className="mt-4 space-y-3">
              {sorted.map((apt) => {
                const time = apt.slot_start ? formatTime(apt.slot_start) : '--:--'
                const status = (apt.status ?? 'new') as LeadStatus
                const paidTotal = Number(apt.paid_total ?? 0)
                const paymentBadge =
                  paidTotal > 0
                    ? `Paid: ${new Intl.NumberFormat('en-KE', {
                        style: 'currency',
                        currency: 'KES',
                      }).format(paidTotal)}`
                    : 'Unpaid'
                return (
                  <div key={apt.id} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-gray-900">{time}</span>
                          <span className="text-sm text-gray-600">{apt.full_name}</span>
                        </div>
                        <p className="mt-1 text-sm text-gray-600">
                          {apt.service} · {apt.phone}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600">
                          <span>Status: {status}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              paidTotal > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {paymentBadge}
                          </span>
                        </div>
                        {apt.notes ? <p className="mt-2 text-sm text-gray-700">{apt.notes}</p> : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => updateStatus(apt.id, 'arrived')}
                          className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          Arrived
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => updateStatus(apt.id, 'completed')}
                          className="rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60"
                        >
                          Complete
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => updateStatus(apt.id, 'no_show')}
                          className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                        >
                          No show
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => updateStatus(apt.id, 'cancelled')}
                          className="rounded-lg bg-gray-600 px-3 py-2 text-xs font-semibold text-white hover:bg-gray-700 disabled:opacity-60"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setPaymentForm({ amount: '', method: 'cash' })
                            setPaymentModal({ open: true, leadId: apt.id, leadName: apt.full_name })
                          }}
                          className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                        >
                          Record payment
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </div>
      {paymentModal.open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-semibold text-gray-900">Record payment</h3>
            <p className="mt-1 text-sm text-gray-600">For {paymentModal.leadName}</p>
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                const amount = Number(paymentForm.amount)
                if (!Number.isFinite(amount) || amount <= 0) {
                  setError('Enter a valid amount to record payment.')
                  return
                }
                recordPayment(paymentModal.leadId, amount, paymentForm.method)
                setPaymentModal({ open: false, leadId: '', leadName: '' })
              }}
            >
              <div>
                <label className="block text-sm font-medium text-gray-700">Amount (KES)</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm((c) => ({ ...c, amount: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Method</label>
                <select
                  value={paymentForm.method}
                  onChange={(e) => setPaymentForm((c) => ({ ...c, method: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
                >
                  <option value="cash">Cash</option>
                  <option value="mpesa">M-Pesa</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentModal({ open: false, leadId: '', leadName: '' })}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700"
                >
                  Save payment
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  )
}
