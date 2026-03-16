'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'

type Patient = {
  id: string
  full_name: string
  phone: string
  email: string | null
  date_of_birth: string | null
  gender: string | null
  created_at: string
}

export default function PatientsPage() {
  const router = useRouter()
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [patients, setPatients] = useState<Patient[]>([])

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    date_of_birth: '',
    gender: '' as '' | 'male' | 'female' | 'other' | 'prefer_not_to_say',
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
      router.replace('/login?next=/patients')
      return null
    }
    return session
  }

  async function loadPatients(silent = false) {
    if (!authReady) return
    if (!silent) setLoading(true)
    setError('')

    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const url = new URL('/api/patients', window.location.origin)
      if (query.trim().length >= 2) url.searchParams.set('search', query.trim())

      const res = await fetch(url.toString(), {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) {
        throw new Error(payload.error ?? 'Failed to load patients.')
      }
      setPatients(payload.data ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load patients.')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    if (!authReady) return
    loadPatients()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2) return patients
    return patients.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        (p.email ?? '').toLowerCase().includes(q)
    )
  }, [patients, query])

  async function createPatient(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const session = await getSessionOrRedirect()
      if (!session) return

      const res = await fetch('/api/patients', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          full_name: form.full_name,
          phone: form.phone,
          email: form.email,
          date_of_birth: form.date_of_birth || undefined,
          gender: form.gender || undefined,
        }),
      })
      const payload = await res.json()
      if (!res.ok) {
        throw new Error(payload.error ?? 'Failed to create patient.')
      }

      setForm({ full_name: '', phone: '', email: '', date_of_birth: '', gender: '' })
      await loadPatients(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create patient.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto w-full max-w-7xl px-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Patients</h1>
            <p className="mt-1 text-sm text-gray-600">Clinic-scoped patient profiles (RLS enforced).</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name / phone / email"
              className="w-72 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
            />
            <button
              type="button"
              onClick={() => loadPatients()}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Search
            </button>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[380px_1fr]">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">New Patient</h2>
            <form onSubmit={createPatient} className="mt-4 space-y-3">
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
                <label className="block text-sm font-medium text-gray-700">Email (optional)</label>
                <input
                  value={form.email}
                  onChange={(e) => setForm((c) => ({ ...c, email: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700">DOB (optional)</label>
                  <input
                    type="date"
                    value={form.date_of_birth}
                    onChange={(e) => setForm((c) => ({ ...c, date_of_birth: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">Gender (optional)</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm((c) => ({ ...c, gender: e.target.value as PatientFormGender }))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900"
                  >
                    <option value="">Select</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Create patient'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-gray-900">Patient List</h2>
              <span className="text-sm text-gray-600">{filtered.length} found</span>
            </div>

            {loading ? <p className="mt-4 text-sm text-gray-600">Loading...</p> : null}

            <div className="mt-4 space-y-3">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => router.push(`/patients/${p.id}`)}
                  className="w-full rounded-xl border border-gray-200 p-4 text-left hover:bg-gray-50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{p.full_name}</p>
                      <p className="mt-1 text-sm text-gray-600">{p.phone}</p>
                      {p.email ? <p className="mt-1 text-xs text-gray-500">{p.email}</p> : null}
                    </div>
                    <span className="text-xs text-gray-500">{new Date(p.created_at).toLocaleDateString()}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

type PatientFormGender = '' | 'male' | 'female' | 'other' | 'prefer_not_to_say'

