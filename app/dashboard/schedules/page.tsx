'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'

type StaffRole = 'owner' | 'dentist' | 'reception'

type DentistOption = { id: string; label: string }

type DentistSchedule = {
  id: string
  dentist_id: string
  clinic_id: string
  day_of_week: number
  start_time: string
  end_time: string
  slot_duration_minutes: number
  created_at: string
}

const dayLabel: Record<number, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
}

export default function DentistSchedulesPage() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [staffRole, setStaffRole] = useState<StaffRole | null>(null)
  const [clinicId, setClinicId] = useState<string>('')
  const [currentUserId, setCurrentUserId] = useState<string>('')
  const [displayName, setDisplayName] = useState('')
  const [nameSaving, setNameSaving] = useState(false)

  const [dentists, setDentists] = useState<DentistOption[]>([])
  const [selectedDentistId, setSelectedDentistId] = useState<string>('')

  const [schedules, setSchedules] = useState<DentistSchedule[]>([])

  const [form, setForm] = useState({
    day_of_week: 1,
    start_time: '09:00',
    end_time: '17:00',
    slot_duration_minutes: 30,
  })

  useEffect(() => setMounted(true), [])

  async function getSessionOrRedirect() {
    const supabase = getBrowserSupabaseClient()
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session) {
      router.replace('/login?next=/dashboard/schedules')
      return null
    }
    return session
  }

  useEffect(() => {
    if (!mounted) return

    const checkStaff = async () => {
      const session = await getSessionOrRedirect()
      if (!session) return

      const supabase = getBrowserSupabaseClient()
      const { data: profile } = await supabase
        .from('staff_profiles')
        .select('role, clinic_id, display_name')
        .eq('user_id', session.user.id)
        .single()

      if (!profile?.role) {
        router.replace('/dashboard')
        return
      }

      const role = profile.role as StaffRole
      setStaffRole(role)
      setClinicId(profile.clinic_id as string)
      setCurrentUserId(session.user.id)
      setDisplayName((profile.display_name as string | null) ?? '')

      if (role === 'reception') {
        router.replace('/dashboard')
        return
      }

      setAuthReady(true)
    }

    checkStaff()
    // Intentionally omit getSessionOrRedirect from deps; it is stable enough for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, router])

  async function loadDentists() {
    setError('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch('/api/dentists', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error ?? 'Failed to load dentists.')

      let list = (payload.data ?? []) as DentistOption[]
      if (staffRole === 'dentist' && currentUserId) {
        list = list.filter((dentist) => dentist.id === currentUserId)
      }
      setDentists(list)
      if (!selectedDentistId && list.length > 0) {
        setSelectedDentistId(list[0].id)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dentists.')
    }
  }

  async function loadSchedules(dentistId: string) {
    if (!dentistId) return
    setError('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch(`/api/dentists/${dentistId}/schedules`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error ?? 'Failed to load schedules.')
      setSchedules((payload.data ?? []) as DentistSchedule[])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load schedules.')
    }
  }

  useEffect(() => {
    if (!authReady) return
    setLoading(true)
    setSuccess('')
    ;(async () => {
      try {
        await loadDentists()
      } finally {
        setLoading(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, staffRole, currentUserId])

  useEffect(() => {
    if (!authReady) return
    if (!selectedDentistId) return
    loadSchedules(selectedDentistId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, selectedDentistId])

  async function createSchedule(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (!selectedDentistId) {
      setError('Select a dentist first.')
      return
    }
    if (!clinicId) {
      setError('Missing clinic_id. Refresh and try again.')
      return
    }

    setSaving(true)
    try {
      const session = await getSessionOrRedirect()
      if (!session) {
        setSaving(false)
        return
      }

      const res = await fetch(`/api/dentists/${selectedDentistId}/schedules`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          clinic_id: clinicId,
          day_of_week: Number(form.day_of_week),
          start_time: form.start_time,
          end_time: form.end_time,
          slot_duration_minutes: Number(form.slot_duration_minutes),
        }),
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error ?? 'Failed to create schedule.')

      setSuccess('Schedule created.')
      await loadSchedules(selectedDentistId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create schedule.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteSchedule(scheduleId: string) {
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch(`/api/dentists/schedules/${scheduleId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error ?? 'Failed to delete schedule.')

      setSuccess('Schedule deleted.')
      await loadSchedules(selectedDentistId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete schedule.')
    } finally {
      setSaving(false)
    }
  }

  const byDay = useMemo(() => {
    const map = new Map<number, DentistSchedule[]>()
    for (const s of schedules) {
      const list = map.get(s.day_of_week) ?? []
      list.push(s)
      map.set(s.day_of_week, list)
    }
    for (const [k, list] of map) {
      list.sort((a, b) => a.start_time.localeCompare(b.start_time))
      map.set(k, list)
    }
    return map
  }, [schedules])

  if (!mounted) return null

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto w-full max-w-6xl px-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Dentist Availability</h1>
            <p className="mt-1 text-sm text-gray-600">
              Set weekly availability that powers Today’s Schedule. Dentists can manage their own availability.
            </p>
            <p className="mt-1 text-xs font-medium text-gray-500">
              Schedules repeat weekly until you update or remove them.
            </p>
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
          <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            {success}
          </div>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[360px_1fr]">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Select Dentist</h2>
            {loading ? <p className="mt-3 text-sm text-gray-600">Loading…</p> : null}
            <div className="mt-3">
              {staffRole === 'dentist' ? (
                <div className="mb-4">
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Your Display Name
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Dr. Jane Doe"
                      className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setError('')
                        setSuccess('')
                        if (!displayName.trim()) {
                          setError('Enter a name to save.')
                          return
                        }
                        const session = await getSessionOrRedirect()
                        if (!session) return
                        setNameSaving(true)
                        try {
                          const res = await fetch('/api/staff/profile', {
                            method: 'PATCH',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${session.access_token}`,
                            },
                            body: JSON.stringify({ display_name: displayName.trim() }),
                          })
                          const payload = await res.json()
                          if (!res.ok) throw new Error(payload.error ?? 'Failed to update name.')
                          setSuccess('Display name saved.')
                          await loadDentists()
                        } catch (e) {
                          setError(e instanceof Error ? e.message : 'Failed to update name.')
                        } finally {
                          setNameSaving(false)
                        }
                      }}
                      className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      {nameSaving ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              ) : null}
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Dentist ID (User ID)</p>
              <select
                value={selectedDentistId}
                onChange={(e) => setSelectedDentistId(e.target.value)}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
                disabled={staffRole === 'dentist'}
              >
                {dentists.length === 0 ? <option value="">No dentists found</option> : null}
                {dentists.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <h2 className="mt-6 text-lg font-semibold text-gray-900">Add Schedule Block</h2>
            <form onSubmit={createSchedule} className="mt-3 space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700">Day</label>
                <select
                  value={form.day_of_week}
                  onChange={(e) => setForm((c) => ({ ...c, day_of_week: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
                >
                  {Object.entries(dayLabel).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Start</label>
                  <input
                    type="time"
                    value={form.start_time}
                    onChange={(e) => setForm((c) => ({ ...c, start_time: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">End</label>
                  <input
                    type="time"
                    value={form.end_time}
                    onChange={(e) => setForm((c) => ({ ...c, end_time: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Slot duration (minutes)</label>
                <input
                  type="number"
                  min={15}
                  max={120}
                  step={5}
                  value={form.slot_duration_minutes}
                  onChange={(e) =>
                    setForm((c) => ({ ...c, slot_duration_minutes: Number(e.target.value || 30) }))
                  }
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
                />
              </div>

              <button
                type="submit"
                disabled={saving || staffRole !== 'owner'}
                className="w-full rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Add schedule'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Existing Schedule</h2>
            <p className="mt-1 text-sm text-gray-600">These blocks drive the available slots on the reception schedule screen.</p>

            {selectedDentistId && schedules.length === 0 ? (
              <p className="mt-4 text-sm text-gray-600">No schedule blocks yet.</p>
            ) : null}

            <div className="mt-4 space-y-4">
              {Array.from(byDay.entries())
                .sort(([a], [b]) => a - b)
                .map(([day, list]) => (
                  <div key={day} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-gray-900">{dayLabel[day] ?? `Day ${day}`}</h3>
                      <span className="text-xs text-gray-500">{list.length} block(s)</span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {list.map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 p-3">
                          <div className="text-sm text-gray-800">
                            <span className="font-semibold">{s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}</span>
                            <span className="ml-2 text-gray-600">({s.slot_duration_minutes}m slots)</span>
                          </div>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => deleteSchedule(s.id)}
                            className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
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
