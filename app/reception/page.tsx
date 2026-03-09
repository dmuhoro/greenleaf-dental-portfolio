'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'

type LeadStatus = 'new' | 'contacted' | 'scheduled' | 'arrived' | 'no_show' | 'cancelled' | 'completed'

type Lead = {
  id: string
  full_name: string
  phone: string
  email: string | null
  service: string
  preferred_date: string | null
  painLevel: number
  priority: 'RED' | 'YELLOW' | 'GREEN'
  source?: 'web' | 'reception'
  status?: LeadStatus
  notes?: string | null
  created_at: string
}

const statusOptions: LeadStatus[] = ['new', 'contacted', 'scheduled', 'arrived', 'no_show', 'cancelled', 'completed']
const statusLabel: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  scheduled: 'Scheduled',
  arrived: 'Arrived',
  no_show: 'No Show',
  cancelled: 'Cancelled',
  completed: 'Completed',
}

export default function ReceptionPage() {
  const router = useRouter()
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all')

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    service: 'General Checkup',
    preferred_date: '',
    painLevel: 5,
    notes: '',
  })

  async function loadLeads(silent = false) {
    if (!authReady) return
    if (!silent) setLoading(true)
    setError('')
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/reception')
        return
      }

      const res = await fetch('/api/leads', {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      })
      const payload = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/reception')
          return
        }
        throw new Error(payload.error ?? 'Failed to load leads')
      }
      setLeads(payload.data ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load leads')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const checkSession = async () => {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/reception')
        return
      }
      setAuthReady(true)
    }
    checkSession()
  }, [router])

  useEffect(() => {
    if (!authReady) return
    loadLeads()
    const interval = setInterval(() => {
      loadLeads(true)
    }, 30000)
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/reception')
        return
      }

      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          ...form,
          source: 'reception',
          status: 'new',
          painLevel: Number(form.painLevel),
        }),
      })

      const payload = await res.json()
      if (!res.ok) {
        throw new Error(payload.error ?? 'Failed to save patient')
      }

      setSuccess('Patient intake saved successfully.')
      setForm({
        full_name: '',
        phone: '',
        email: '',
        service: 'General Checkup',
        preferred_date: '',
        painLevel: 5,
        notes: '',
      })
      await loadLeads()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save patient')
    } finally {
      setSaving(false)
    }
  }

  async function updateLead(id: string, status: LeadStatus, notes?: string | null) {
    setUpdatingId(id)
    setError('')
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/reception')
        return
      }

      const res = await fetch('/api/leads', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ id, status, notes }),
      })

      const payload = await res.json()
      if (!res.ok) {
        setError(payload.error ?? 'Failed to update status')
        return
      }

      setLeads((current) => current.map((lead) => (lead.id === id ? payload.data : lead)))
    } finally {
      setUpdatingId(null)
    }
  }

  const filteredLeads = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return leads.filter((lead) => {
      const matchesStatus = statusFilter === 'all' ? true : (lead.status ?? 'new') === statusFilter
      const matchesQuery =
        normalizedQuery.length === 0
          ? true
          : lead.full_name.toLowerCase().includes(normalizedQuery) ||
            lead.phone.toLowerCase().includes(normalizedQuery) ||
            lead.service.toLowerCase().includes(normalizedQuery)

      return matchesStatus && matchesQuery
    })
  }, [leads, query, statusFilter])

  const stats = useMemo(() => {
    return {
      total: leads.length,
      red: leads.filter((l) => l.priority === 'RED').length,
      waiting: leads.filter((l) => (l.status ?? 'new') !== 'completed' && (l.status ?? 'new') !== 'cancelled').length,
    }
  }, [leads])

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 lg:grid-cols-[1fr_1.3fr]">
        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Reception Intake</h1>
              <p className="mt-2 text-sm text-gray-600">Capture walk-ins, phone calls, and update appointment progress.</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const supabase = getBrowserSupabaseClient()
                await supabase.auth.signOut()
                router.replace('/login')
              }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              Sign out
            </button>
          </div>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <input
              required
              placeholder="Full name"
              value={form.full_name}
              onChange={(e) => setForm((v) => ({ ...v, full_name: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
            <input
              required
              placeholder="Phone number"
              value={form.phone}
              onChange={(e) => setForm((v) => ({ ...v, phone: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={form.email}
              onChange={(e) => setForm((v) => ({ ...v, email: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
            <select
              value={form.service}
              onChange={(e) => setForm((v) => ({ ...v, service: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            >
              <option>General Checkup</option>
              <option>Teeth Cleaning</option>
              <option>Filling</option>
              <option>Root Canal</option>
              <option>Teeth Whitening</option>
              <option>Braces Consultation</option>
              <option>Emergency Care</option>
            </select>
            <input
              type="date"
              value={form.preferred_date}
              onChange={(e) => setForm((v) => ({ ...v, preferred_date: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />

            <label className="block text-sm font-medium text-gray-700">Pain level: {form.painLevel}/10</label>
            <input
              type="range"
              min="1"
              max="10"
              value={form.painLevel}
              onChange={(e) => setForm((v) => ({ ...v, painLevel: Number(e.target.value) }))}
              className="w-full"
            />

            <textarea
              placeholder="Notes (optional)"
              value={form.notes}
              onChange={(e) => setForm((v) => ({ ...v, notes: e.target.value }))}
              className="h-20 w-full rounded-lg border border-gray-300 px-3 py-2"
            />

            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            {success ? <p className="text-sm text-green-700">{success}</p> : null}

            <button
              disabled={saving}
              type="submit"
              className="w-full rounded-lg bg-teal-600 py-3 font-semibold text-white hover:bg-teal-700 disabled:bg-gray-400"
            >
              {saving ? 'Saving...' : 'Save Intake'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold text-gray-900">Today&apos;s Queue</h2>
            <span className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">Total: {stats.total}</span>
            <span className="rounded-full bg-red-100 px-3 py-1 text-sm text-red-700">RED: {stats.red}</span>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-700">Active: {stats.waiting}</span>
            <button
              onClick={() => {
                loadLeads()
              }}
              className="ml-auto rounded-lg border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:bg-gray-100"
            >
              Refresh
            </button>
          </div>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search patient, phone, or service"
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | LeadStatus)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="all">All statuses</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {statusLabel[status]}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <p className="py-12 text-center text-gray-500">Loading leads...</p>
          ) : filteredLeads.length === 0 ? (
            <p className="py-12 text-center text-gray-500">No patient intake records yet.</p>
          ) : (
            <div className="space-y-3">
              {filteredLeads.map((lead) => (
                <div key={lead.id} className="rounded-xl border border-gray-200 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-lg font-bold text-gray-900">{lead.full_name}</p>
                    <span className="rounded-full bg-gray-100 px-2 py-1 text-xs uppercase text-gray-700">{lead.source ?? 'web'}</span>
                    <span className="rounded-full bg-yellow-100 px-2 py-1 text-xs text-yellow-800">{lead.priority}</span>
                  </div>
                  <p className="mt-1 text-sm text-gray-700">{lead.phone}</p>
                  <p className="text-sm text-gray-600">{lead.service}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label className="text-xs text-gray-600">Status</label>
                    <select
                      value={lead.status ?? 'new'}
                      onChange={(e) => updateLead(lead.id, e.target.value as LeadStatus, lead.notes)}
                      className="rounded-md border border-gray-300 px-2 py-1 text-sm"
                      disabled={updatingId === lead.id}
                    >
                      {statusOptions.map((status) => (
                        <option key={status} value={status}>
                          {statusLabel[status]}
                        </option>
                      ))}
                    </select>
                    {updatingId === lead.id ? <span className="text-xs text-gray-500">Saving...</span> : null}
                  </div>
                  <div className="mt-3">
                    <textarea
                      defaultValue={lead.notes ?? ''}
                      placeholder="Add quick notes"
                      className="h-16 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                      onBlur={(e) => {
                        const nextNotes = e.target.value.trim()
                        const prevNotes = (lead.notes ?? '').trim()
                        if (nextNotes === prevNotes) return
                        updateLead(lead.id, lead.status ?? 'new', nextNotes)
                      }}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      href={`tel:${lead.phone}`}
                      className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                    >
                      Call
                    </a>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(lead.phone)}
                      className="rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
                    >
                      Copy Phone
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
