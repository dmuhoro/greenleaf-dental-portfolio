'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'

type LeadStatus = 'new' | 'contacted' | 'scheduled' | 'arrived' | 'no_show' | 'cancelled' | 'completed'
type StaffRole = 'owner' | 'dentist' | 'reception'

interface Lead {
  id: string
  full_name: string
  phone: string
  email: string | null
  service: string
  preferred_date: string | null
  painLevel: number
  priority: 'RED' | 'YELLOW' | 'GREEN'
  status?: LeadStatus
  source?: 'web' | 'reception'
  notes?: string | null
  created_at: string
  paid_total?: number
}

interface LeadEvent {
  id: string
  lead_id: string
  actor_role: 'owner' | 'dentist' | 'reception'
  event_type: 'lead_created' | 'status_change' | 'note_updated'
  old_value: { status?: LeadStatus; notes?: string | null } | null
  new_value: { status?: LeadStatus; notes?: string | null } | null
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

export default function Dashboard() {
  const router = useRouter()
  const [leads, setLeads] = useState<Lead[]>([])
  const [events, setEvents] = useState<LeadEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [mounted, setMounted] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all')
  const [sourceFilter, setSourceFilter] = useState<'all' | 'web' | 'reception'>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'RED' | 'YELLOW' | 'GREEN'>('all')

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!mounted || !authReady) return

    const fetchLeads = async (silent = false) => {
      try {
        if (!silent) setLoading(true)
        const supabase = getBrowserSupabaseClient()
        const {
          data: { session },
        } = await supabase.auth.getSession()

        if (!session) {
          router.replace('/login?next=/dashboard')
          return
        }

        const response = await fetch('/api/leads', {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        })
        const payload = await response.json()
        if (!response.ok) {
          if (response.status === 401) {
            router.replace('/login?next=/dashboard')
            return
          }
          throw new Error(payload.error ?? 'Failed to fetch leads')
        }
        setLeads((payload.data || []) as Lead[])
        setEvents((payload.events || []) as LeadEvent[])
      } catch {
      } finally {
        setLoading(false)
      }
    }

    fetchLeads()
    const interval = setInterval(() => fetchLeads(true), 30000)
    return () => clearInterval(interval)
  }, [mounted, authReady, router])

  useEffect(() => {
    if (!mounted) return
    const checkSession = async () => {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard')
        return
      }

      const { data: profile } = await supabase
        .from('staff_profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .limit(1)
        .maybeSingle()

      if (profile?.role) {
        setStaffRole(profile.role as StaffRole)
      }
      setAuthReady(true)
    }
    checkSession()
  }, [mounted, router])

  if (!mounted) return null

  const getPriorityStyle = (priority: string) => {
    switch (priority) {
      case 'RED': return 'bg-red-50 border-red-500 shadow-red-200'
      case 'YELLOW': return 'bg-yellow-50 border-yellow-500 shadow-yellow-200'
      default: return 'bg-green-50 border-green-500 shadow-green-200'
    }
  }

  const getPriorityBadge = (priority: string, painLevel: number) => {
    switch (priority) {
      case 'RED': return `🔴 EMERGENCY (${painLevel}/10)`
      case 'YELLOW': return `🟡 URGENT (${painLevel}/10)`
      default: return `🟢 ROUTINE (${painLevel}/10)`
    }
  }

  const getStatusBadge = (status: LeadStatus) => {
    switch (status) {
      case 'new': return 'bg-slate-100 text-slate-800'
      case 'contacted': return 'bg-indigo-100 text-indigo-800'
      case 'scheduled': return 'bg-sky-100 text-sky-800'
      case 'arrived': return 'bg-emerald-100 text-emerald-800'
      case 'completed': return 'bg-emerald-200 text-emerald-900'
      case 'no_show': return 'bg-rose-100 text-rose-800'
      case 'cancelled': return 'bg-gray-200 text-gray-800'
      default: return 'bg-gray-100 text-gray-800'
    }
  }

  const filteredLeads = leads.filter((lead) => {
    const normalizedQuery = query.trim().toLowerCase()
    const matchesQuery =
      normalizedQuery.length === 0
        ? true
        : lead.full_name.toLowerCase().includes(normalizedQuery) ||
          lead.phone.toLowerCase().includes(normalizedQuery) ||
          lead.service.toLowerCase().includes(normalizedQuery)
    const matchesStatus = statusFilter === 'all' ? true : (lead.status ?? 'new') === statusFilter
    const matchesSource = sourceFilter === 'all' ? true : (lead.source ?? 'web') === sourceFilter
    const matchesPriority = priorityFilter === 'all' ? true : lead.priority === priorityFilter

    return matchesQuery && matchesStatus && matchesSource && matchesPriority
  })

  const eventsByLead = events.reduce<Record<string, LeadEvent[]>>((acc, event) => {
    if (!acc[event.lead_id]) acc[event.lead_id] = []
    acc[event.lead_id].push(event)
    return acc
  }, {})

  const kpis = (() => {
    const activeQueue = leads.filter(
      (l) => !['completed', 'cancelled'].includes(l.status ?? 'new')
    ).length

    const noShowCount = leads.filter((l) => (l.status ?? 'new') === 'no_show').length
    const resolvedCount = leads.filter((l) =>
      ['arrived', 'completed', 'no_show'].includes(l.status ?? 'new')
    ).length

    const noShowRate = resolvedCount === 0 ? 0 : (noShowCount / resolvedCount) * 100

    const firstContactHours = leads
      .map((lead) => {
        const leadEvents = eventsByLead[lead.id] ?? []
        const firstContact = leadEvents
          .filter(
            (event) =>
              event.event_type === 'status_change' &&
              ['contacted', 'scheduled', 'arrived', 'completed'].includes(event.new_value?.status ?? '')
          )
          .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0]

        if (!firstContact) return null

        const createdAt = new Date(lead.created_at).getTime()
        const contactedAt = new Date(firstContact.created_at).getTime()
        if (Number.isNaN(createdAt) || Number.isNaN(contactedAt) || contactedAt < createdAt) return null
        return (contactedAt - createdAt) / (1000 * 60 * 60)
      })
      .filter((hours): hours is number => hours !== null)

    const avgFirstContactHours =
      firstContactHours.length === 0
        ? 0
        : firstContactHours.reduce((sum, current) => sum + current, 0) / firstContactHours.length

    return { activeQueue, noShowRate, avgFirstContactHours }
  })()

  const ownerInsights = (() => {
    const total = leads.length
    const webLeads = leads.filter((lead) => (lead.source ?? 'web') === 'web').length
    const receptionLeads = leads.filter((lead) => (lead.source ?? 'web') === 'reception').length
    const completed = leads.filter((lead) => (lead.status ?? 'new') === 'completed').length
    const conversionRate = total === 0 ? 0 : (completed / total) * 100
    const statusChangesByReception = events.filter(
      (event) => event.event_type === 'status_change' && event.actor_role === 'reception'
    ).length
    const statusChangesByDentist = events.filter(
      (event) => event.event_type === 'status_change' && event.actor_role === 'dentist'
    ).length

    return {
      webLeads,
      receptionLeads,
      conversionRate,
      statusChangesByReception,
      statusChangesByDentist,
    }
  })()

  const getEventLabel = (event: LeadEvent) => {
    if (event.event_type === 'lead_created') return 'Lead created'
    if (event.event_type === 'note_updated') return 'Notes updated'

    const oldStatus = event.old_value?.status ? statusLabel[event.old_value.status] : 'Unknown'
    const newStatus = event.new_value?.status ? statusLabel[event.new_value.status] : 'Unknown'
    return `Status: ${oldStatus} -> ${newStatus}`
  }

  const updateLeadStatus = async (id: string, status: LeadStatus) => {
    setUpdatingId(id)
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard')
        return
      }

      const response = await fetch('/api/leads', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ id, status }),
      })
      const payload = await response.json()
      if (!response.ok) {
        return
      }

      setLeads((current) => current.map((lead) => (lead.id === id ? payload.data : lead)))
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-8 border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-4xl font-bold bg-gradient-to-r from-teal-600 to-blue-600 bg-clip-text text-transparent">
                🦷 Green Leaf Dental Dashboard
              </h1>
              <p className="text-gray-600 mt-2">Priority leads - Call RED first</p>
            </div>
            <div className="flex items-center gap-3">
              {staffRole === 'owner' || staffRole === 'dentist' ? (
                <button
                  type="button"
                  onClick={() => router.push('/dashboard/schedules')}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                >
                  Availability
                </button>
              ) : null}
              {staffRole === 'owner' ? (
                <button
                  type="button"
                  onClick={() => router.push('/dashboard/ledger')}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                >
                  Ledger
                </button>
              ) : null}
              {staffRole === 'owner' ? (
                <button
                  type="button"
                  onClick={() => router.push('/dashboard/invoices')}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                >
                  Invoices
                </button>
              ) : null}
              {staffRole === 'owner' ? (
                <button
                  type="button"
                  onClick={() => router.push('/dashboard/treatments')}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                >
                  Treatments
                </button>
              ) : null}
              {staffRole === 'owner' ? (
                <button
                  type="button"
                  onClick={() => router.push('/dashboard/reminders')}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                >
                  Reminders
                </button>
              ) : null}
              {staffRole === 'owner' ? (
                <button
                  type="button"
                  onClick={() => router.push('/dashboard/reports')}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
                >
                  Reports
                </button>
              ) : null}
              <div className="text-2xl font-bold">
                {leads.length} {leads.length === 1 ? 'lead' : 'leads'}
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
          </div>
        </div>

        {/* Priority Stats */}
        <div className="grid md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white rounded-2xl p-8 shadow-xl border border-gray-200 text-center">
            <div className="text-4xl mb-2">🔴</div>
            <h3 className="text-2xl font-bold text-red-600 mb-1">
              {leads.filter(l => l.priority === 'RED').length}
            </h3>
            <p className="text-gray-600">EMERGENCIES</p>
            <p className="text-sm text-red-600 font-semibold mt-1">Call NOW</p>
          </div>
          <div className="bg-white rounded-2xl p-8 shadow-xl border border-gray-200 text-center">
            <div className="text-4xl mb-2">🟡</div>
            <h3 className="text-2xl font-bold text-yellow-600 mb-1">
              {leads.filter(l => l.priority === 'YELLOW').length}
            </h3>
            <p className="text-gray-600">URGENT</p>
            <p className="text-sm text-yellow-600 font-semibold mt-1">Call Today</p>
          </div>
          <div className="bg-white rounded-2xl p-8 shadow-xl border border-gray-200 text-center">
            <div className="text-4xl mb-2">🟢</div>
            <h3 className="text-2xl font-bold text-green-600 mb-1">
              {leads.filter(l => l.priority === 'GREEN').length}
            </h3>
            <p className="text-gray-600">ROUTINE</p>
            <p className="text-sm text-green-600 font-semibold mt-1">Next Week</p>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white rounded-2xl p-6 shadow-xl border border-gray-200">
            <p className="text-sm text-gray-500">Active Queue</p>
            <p className="text-3xl font-bold text-blue-700">{kpis.activeQueue}</p>
          </div>
          <div className="bg-white rounded-2xl p-6 shadow-xl border border-gray-200">
            <p className="text-sm text-gray-500">Time to First Contact</p>
            <p className="text-3xl font-bold text-indigo-700">{kpis.avgFirstContactHours.toFixed(1)}h</p>
          </div>
          <div className="bg-white rounded-2xl p-6 shadow-xl border border-gray-200">
            <p className="text-sm text-gray-500">No-show Rate</p>
            <p className="text-3xl font-bold text-red-700">{kpis.noShowRate.toFixed(1)}%</p>
          </div>
        </div>

        {staffRole === 'owner' ? (
          <div className="mb-8 rounded-2xl border border-indigo-200 bg-indigo-50 p-6 shadow-sm">
            <h2 className="text-xl font-bold text-indigo-900">Owner Insights</h2>
            <p className="mt-1 text-sm text-indigo-700">Weekly business snapshot for operational decisions.</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-indigo-100 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500">Web Leads</p>
                <p className="text-2xl font-bold text-indigo-700">{ownerInsights.webLeads}</p>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500">Reception Leads</p>
                <p className="text-2xl font-bold text-indigo-700">{ownerInsights.receptionLeads}</p>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500">Completion Rate</p>
                <p className="text-2xl font-bold text-indigo-700">{ownerInsights.conversionRate.toFixed(1)}%</p>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500">Reception Status Updates</p>
                <p className="text-2xl font-bold text-indigo-700">{ownerInsights.statusChangesByReception}</p>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-gray-500">Dentist Status Updates</p>
                <p className="text-2xl font-bold text-indigo-700">{ownerInsights.statusChangesByDentist}</p>
              </div>
            </div>
          </div>
        ) : null}

        {/* Leads List */}
        <div className="bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
          <div className="p-6 border-b border-gray-200 bg-gradient-to-r from-gray-50 to-gray-100">
            <h2 className="text-2xl font-bold text-gray-900">Latest Leads</h2>
            <p className="text-gray-600 text-sm">Auto-refreshes every 30 seconds</p>
            <div className="mt-4 grid gap-3 lg:grid-cols-4">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, phone, service"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | LeadStatus)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              >
                <option value="all">All statuses</option>
                {statusOptions.map((status) => (
                  <option key={status} value={status}>
                    {statusLabel[status]}
                  </option>
                ))}
              </select>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | 'web' | 'reception')}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              >
                <option value="all">All sources</option>
                <option value="web">Web</option>
                <option value="reception">Reception</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'all' | 'RED' | 'YELLOW' | 'GREEN')}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              >
                <option value="all">All priority</option>
                <option value="RED">RED</option>
                <option value="YELLOW">YELLOW</option>
                <option value="GREEN">GREEN</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center">
              <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
              <p className="mt-4 text-gray-600">Loading leads...</p>
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="p-12 text-center">
              <div className="text-6xl mb-4">📭</div>
              <h3 className="text-2xl font-bold text-gray-600 mb-2">No leads yet</h3>
              <p className="text-gray-500">Bookings will appear here automatically</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-200 max-h-[70vh] overflow-y-auto">
              {filteredLeads.slice(0, 50).map((lead) => (
                <div
                  key={lead.id}
                  className={`p-6 hover:shadow-md transition-all ${getPriorityStyle(lead.priority)}`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 bg-gradient-to-r from-teal-500 to-blue-500 rounded-2xl flex items-center justify-center text-white font-bold text-lg">
                        {lead.full_name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="text-xl font-bold text-gray-900">{lead.full_name}</h3>
                        <p className="text-2xl font-bold text-gray-600">{lead.phone}</p>
                      </div>
                    </div>
                    <span className={`px-4 py-2 rounded-full text-sm font-bold shadow-lg ${
                      lead.priority === 'RED' ? 'bg-red-200 text-red-800' :
                      lead.priority === 'YELLOW' ? 'bg-yellow-200 text-yellow-800' :
                      'bg-green-200 text-green-800'
                    }`}>
                      {getPriorityBadge(lead.priority, lead.painLevel)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm mb-4">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold uppercase text-gray-600 ring-1 ring-gray-200">
                        Service
                      </span>
                      <span className="font-semibold text-gray-900">{lead.service}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold uppercase text-gray-600 ring-1 ring-gray-200">
                        Date
                      </span>
                      <span className="font-semibold text-gray-900">
                        {lead.preferred_date ? new Date(lead.preferred_date).toLocaleDateString() : 'TBD'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold uppercase text-gray-600 ring-1 ring-gray-200">
                        Email
                      </span>
                      <span className="font-mono text-xs text-gray-900">{lead.email || 'N/A'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold uppercase text-gray-600 ring-1 ring-gray-200">
                        Source
                      </span>
                      <span className="font-semibold uppercase text-gray-900">{lead.source ?? 'web'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold uppercase text-gray-600 ring-1 ring-gray-200">
                        Status
                      </span>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${getStatusBadge(
                          lead.status ?? 'new'
                        )}`}
                      >
                        {statusLabel[lead.status ?? 'new']}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold uppercase text-gray-600 ring-1 ring-gray-200">
                        Payment
                      </span>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          (lead.paid_total ?? 0) > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {(lead.paid_total ?? 0) > 0
                          ? `Paid: ${new Intl.NumberFormat('en-KE', {
                              style: 'currency',
                              currency: 'KES',
                            }).format(lead.paid_total ?? 0)}`
                          : 'Unpaid'}
                      </span>
                    </div>
                  </div>
                  {lead.notes ? <p className="mb-4 rounded-lg bg-white/70 p-3 text-sm text-gray-700">📝 {lead.notes}</p> : null}
                  <div className="mb-4 rounded-lg bg-white/70 p-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Activity timeline</p>
                    {(eventsByLead[lead.id] ?? []).slice(0, 4).map((event) => (
                      <p key={event.id} className="mb-1 text-xs text-gray-700 last:mb-0">
                        {new Date(event.created_at).toLocaleString()} • {event.actor_role} • {getEventLabel(event)}
                      </p>
                    ))}
                    {(eventsByLead[lead.id] ?? []).length === 0 ? (
                      <p className="text-xs text-gray-500">No events yet</p>
                    ) : null}
                  </div>
                  <div className="mb-4 flex flex-wrap items-center gap-2">
                    <label className="text-sm font-semibold text-gray-700">Update status:</label>
                    <select
                      value={lead.status ?? 'new'}
                      onChange={(e) => updateLeadStatus(lead.id, e.target.value as LeadStatus)}
                      className="rounded-md border-2 border-gray-400 bg-white px-2 py-1 text-sm font-semibold text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none"
                      disabled={updatingId === lead.id}
                    >
                      {statusOptions.map((status) => (
                        <option key={status} value={status}>
                          {statusLabel[status]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-gray-200">
                    <a
                      href={`tel:${lead.phone}`}
                      className="flex-1 bg-gradient-to-r from-blue-600 to-blue-700 text-white py-3 px-6 rounded-xl font-semibold text-center hover:from-blue-700 hover:to-blue-800 shadow-lg transition-all flex items-center justify-center gap-2"
                    >
                      📞 Call NOW
                    </a>
                    <a
                      href={`mailto:${lead.email}`}
                      className="flex-1 bg-gray-100 text-gray-800 py-3 px-6 rounded-xl font-semibold text-center hover:bg-gray-200 transition-all border border-gray-300"
                    >
                      ✉️ Email
                    </a>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(lead.phone)
                        alert('Phone copied!')
                      }}
                      className="bg-teal-600 text-white py-3 px-6 rounded-xl font-semibold hover:bg-teal-700 transition-all shadow-lg"
                    >
                      📋 Copy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
