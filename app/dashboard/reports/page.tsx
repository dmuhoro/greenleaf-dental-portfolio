'use client'

import { useEffect, useState } from 'react'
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
type ReportResponse = {
  range: RangeKey
  rows: Lead[]
  metrics: {
    byStatus: Record<LeadStatus, number>
    noShowRate: number
    completionRate: number
    total: number
  }
}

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
  const [error, setError] = useState('')
  const [leads, setLeads] = useState<Lead[]>([])
  const [range, setRange] = useState<RangeKey>('7d')
  const [totals, setTotals] = useState<ReportResponse['metrics']>({
    byStatus: {
      new: 0,
      contacted: 0,
      scheduled: 0,
      arrived: 0,
      no_show: 0,
      cancelled: 0,
      completed: 0,
    },
    noShowRate: 0,
    completionRate: 0,
    total: 0,
  })

  useEffect(() => {
    const loadReports = async () => {
      setLoading(true)
      setError('')
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        router.replace('/login?next=/dashboard/reports')
        return
      }

      const res = await fetch(`/api/reports?range=${range}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      })

      const payload = (await res.json()) as ReportResponse | { error: string }

      if (!res.ok) {
        if (res.status === 401) {
          router.replace('/login?next=/dashboard/reports')
          return
        }
        if (res.status === 403) {
          router.replace('/dashboard')
          return
        }
        setError((payload as { error: string }).error || 'Failed to load reports.')
        setLoading(false)
        return
      }

      const typed = payload as ReportResponse
      setLeads(typed.rows)
      setTotals(typed.metrics)
      setLoading(false)
    }

    loadReports()
  }, [router, range])

  const exportCsv = () => {
    const csv = toCsv(leads)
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

          {error ? <p className="mb-4 text-sm text-red-600">{error}</p> : null}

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
            <p className="text-2xl font-bold text-gray-900">{totals.total}</p>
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
              {leads.map((lead) => (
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
