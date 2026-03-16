'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'

type StaffRole = 'owner' | 'dentist' | 'reception'

type ReminderJob = {
  id: string
  lead_id: string | null
  channel: 'sms' | 'whatsapp'
  template: string
  scheduled_for: string
  status: 'pending' | 'sent' | 'failed' | 'cancelled'
  created_at: string
}

function fmt(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString()
}

export default function RemindersDashboardPage() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [running, setRunning] = useState(false)

  const [stats, setStats] = useState<{ pending_total: number; pending_due: number } | null>(null)
  const [upcoming, setUpcoming] = useState<ReminderJob[]>([])
  const [recentSent, setRecentSent] = useState<ReminderJob[]>([])
  const [recentFailed, setRecentFailed] = useState<ReminderJob[]>([])

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    if (!mounted) return
    const checkOwner = async () => {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/reminders')
        return
      }

      const { data: profile } = await supabase
        .from('staff_profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .single()

      const role = (profile?.role ?? null) as StaffRole | null
      if (role !== 'owner') {
        router.replace('/dashboard')
        return
      }

      setAuthReady(true)
    }
    checkOwner()
  }, [mounted, router])

  async function load() {
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/reminders')
        return
      }

      const res = await fetch('/api/reminders?limit=50', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error ?? 'Failed to load reminders.')

      setStats(payload.stats ?? null)
      setUpcoming((payload.upcoming ?? []) as ReminderJob[])
      setRecentSent((payload.recent_sent ?? []) as ReminderJob[])
      setRecentFailed((payload.recent_failed ?? []) as ReminderJob[])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load reminders.')
    } finally {
      setLoading(false)
    }
  }

  async function runNow() {
    setError('')
    setSuccess('')
    setRunning(true)
    try {
      const supabase = getBrowserSupabaseClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.replace('/login?next=/dashboard/reminders')
        return
      }

      const res = await fetch('/api/reminders/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` },
      })
      const payload = await res.json()
      if (!res.ok) {
        throw new Error(payload.error ?? 'Failed to run reminders.')
      }
      setSuccess(`Processed ${payload.processed ?? 0} reminder(s).`)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to run reminders.')
    } finally {
      setRunning(false)
    }
  }

  useEffect(() => {
    if (!authReady) return
    load()
    const id = setInterval(() => load(), 30_000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady])

  if (!mounted) return null

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto w-full max-w-6xl px-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Reminders</h1>
            <p className="mt-1 text-sm text-gray-600">
              Operational automation visibility. Worker currently marks jobs as sent (SMS sending not wired yet).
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
            <button
              type="button"
              onClick={() => load()}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => runNow()}
              className="rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:bg-gray-400"
              disabled={running}
            >
              {running ? 'Running...' : 'Run Worker'}
            </button>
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

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Queue Health</h2>
            {loading ? <p className="mt-3 text-sm text-gray-600">Loading...</p> : null}
            {!loading && stats ? (
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">Pending (total)</dt>
                  <dd className="font-semibold text-gray-900">{stats.pending_total}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">Pending (due now)</dt>
                  <dd className="font-semibold text-gray-900">{stats.pending_due}</dd>
                </div>
              </dl>
            ) : null}
            <p className="mt-4 text-xs text-gray-500">
              Cron should call <code className="font-mono">/api/reminders/run</code> every 1-5 minutes.
            </p>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Next Up</h2>
            <p className="mt-1 text-sm text-gray-600">Upcoming pending reminders (soonest first).</p>
            <div className="mt-4 space-y-2">
              {upcoming.length === 0 ? (
                <p className="text-sm text-gray-600">No pending reminders.</p>
              ) : (
                upcoming.slice(0, 10).map((j) => (
                  <div key={j.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-gray-900">{j.template}</span>
                      <span className="text-xs text-gray-600">{j.channel}</span>
                    </div>
                    <div className="mt-1 text-xs text-gray-600">{fmt(j.scheduled_for)}</div>
                    {j.lead_id ? (
                      <div className="mt-1 text-[11px] text-gray-500">Lead: {j.lead_id}</div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Recent Sent</h2>
            <div className="mt-4 space-y-2">
              {recentSent.length === 0 ? (
                <p className="text-sm text-gray-600">No sent reminders yet.</p>
              ) : (
                recentSent.slice(0, 10).map((j) => (
                  <div key={j.id} className="rounded-lg border border-gray-200 p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-gray-900">{j.template}</span>
                      <span className="text-xs text-gray-600">{fmt(j.scheduled_for)}</span>
                    </div>
                    <div className="mt-1 text-xs text-gray-600">{j.channel}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Recent Failed</h2>
            <div className="mt-4 space-y-2">
              {recentFailed.length === 0 ? (
                <p className="text-sm text-gray-600">No failed reminders.</p>
              ) : (
                recentFailed.slice(0, 10).map((j) => (
                  <div key={j.id} className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-gray-900">{j.template}</span>
                      <span className="text-xs text-gray-600">{fmt(j.scheduled_for)}</span>
                    </div>
                    <div className="mt-1 text-xs text-gray-600">{j.channel}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
