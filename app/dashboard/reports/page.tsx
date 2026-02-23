'use client'

import { useEffect, useMemo, useState } from 'react'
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
  status?: LeadStatus
  source?: 'web' | 'reception'
  notes?: string | null
  created_at: string
}

type RangeKey = '7d' | '30d'
const REPORT_NOW_TS = Date.now()

function toCsv(rows: Lead[]) {
  const header = ['created_at', 'full_name', 'phone', 'email', 'service', 'status', 'priority', 'source', 'notes']
  const lines = rows.map((row) => {
    const values = [
      row.created_at,
      row.full_name,
      row.phone,
      row.email || '',
      row.service,
      row.status || 'new',
      row.priority,
      row.source || 'web',
      row.notes || '',
    ]

    return values
      .map((value) => {
        const escaped = String(value).replaceAll('"', '""')
        return `"${escaped}"`
      })
      .join(',')
  })

  return [header.join(','), ...lines].join('\n')
}

export default function ReportsPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [leads, setLeads] = useState<Lead[]>([])
  const [range, setRange] = useState<RangeKey>('7d')

  useEffect(() => {
    const init = async () => {
      setLoading(true)
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        router.replace('/login?next=/dashboard/reports')
        return
      }

      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        router.replace('/login?next=/dashboard/reports')
        return
      }

      const { data: profile } = await supabase
        .from('staff_profiles')
        .select('role')
        .eq('user_id', user.id)
        .single()

      if (!profile || profile.role !== 'owner') {
        router.replace('/dashboard')
        return
      }

      setAuthorized(true)

      const res = await fetch('/api/leads', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      })
      const payload = await res.json()
      if (!res.ok) {
        setLeads([])
        setLoading(false)
        return
      }

      setLeads(payload.data ?? [])
      setLoading(false)
    }

    init()
  }, [router])

  const filteredLeads = useMemo(() => {
    const days = range === '7d' ? 7 : 30
    const start = REPORT_NOW_TS - days * 24 * 60 * 60 * 1000

    return leads.filter((lead) => new Date(lead.created_at).getTime() >= start)
  }, [leads, range])

  const totals = useMemo(() => {
    const byStatus: Record<LeadStatus, number> = {
      new: 0,
      contacted: 0,
      scheduled: 0,
      arrived: 0,
      no_show: 0,
      cancelled: 0,
      completed: 0,
    }

    for (const lead of filteredLeads) {
      byStatus[lead.status ?? 'new'] += 1
    }

    const resolved = byStatus.completed + byStatus.no_show + byStatus.arrived
    const noShowRate = resolved === 0 ? 0 : (byStatus.no_show / resolved) * 100
    const completionRate = resolved === 0 ? 0 : (byStatus.completed / resolved) * 100

    return { byStatus, noShowRate, completionRate }
  }, [filteredLeads])

  const exportCsv = () => {
    const csv = toCsv(filteredLeads)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `greenleaf-report-${range}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return <div className="min-h-screen p-8 text-center text-gray-600">Loading reports...</div>
  }

  if (!authorized) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">Weekly/Monthly Reports</h1>
            <button
              className={`rounded-lg px-3 py-2 text-sm ${range === '7d' ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-700'}`}
              onClick={() => setRange('7d')}
            >
              Last 7 days
            </button>
            <button
              className={`rounded-lg px-3 py-2 text-sm ${range === '30d' ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-700'}`}
              onClick={() => setRange('30d')}
            >
              Last 30 days
            </button>
            <button
              className="ml-auto rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
              onClick={() => router.push('/dashboard')}
            >
              Back to Dashboard
            </button>
            <button
              className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
              onClick={exportCsv}
            >
              Export CSV
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">New</p>
            <p className="text-2xl font-bold text-gray-900">{totals.byStatus.new}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">Contacted</p>
            <p className="text-2xl font-bold text-gray-900">{totals.byStatus.contacted}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">Scheduled</p>
            <p className="text-2xl font-bold text-gray-900">{totals.byStatus.scheduled}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">Completed</p>
            <p className="text-2xl font-bold text-gray-900">{totals.byStatus.completed}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">No Show</p>
            <p className="text-2xl font-bold text-red-700">{totals.byStatus.no_show}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">No-show Rate</p>
            <p className="text-2xl font-bold text-red-700">{totals.noShowRate.toFixed(1)}%</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">Completion Rate</p>
            <p className="text-2xl font-bold text-green-700">{totals.completionRate.toFixed(1)}%</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-500">Total Leads ({range})</p>
            <p className="text-2xl font-bold text-gray-900">{filteredLeads.length}</p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-gray-700">Date</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-700">Patient</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-700">Service</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-700">Status</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-700">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredLeads.map((lead) => (
                <tr key={lead.id}>
                  <td className="px-4 py-3 text-gray-700">{new Date(lead.created_at).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-gray-900">{lead.full_name}</td>
                  <td className="px-4 py-3 text-gray-700">{lead.service}</td>
                  <td className="px-4 py-3 text-gray-700">{lead.status ?? 'new'}</td>
                  <td className="px-4 py-3 text-gray-700">{lead.source ?? 'web'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
