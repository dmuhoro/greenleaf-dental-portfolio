'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'

import { getBrowserSupabaseClient } from '@/app/lib/supabase-browser'

type Patient = {
  id: string
  full_name: string
  phone: string
  email: string | null
  date_of_birth: string | null
  gender: string | null
  medical_notes: string | null
  allergies: string | null
  created_at: string
}

type LinkedLead = {
  id: string
  full_name: string
  service: string
  preferred_date: string | null
  status: string | null
  created_at: string
}

export default function PatientDetailsPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [appointments, setAppointments] = useState<LinkedLead[]>([])

  useEffect(() => {
    const run = async () => {
      setLoading(true)
      setError('')
      try {
        const supabase = getBrowserSupabaseClient()
        const {
          data: { session },
        } = await supabase.auth.getSession()
        if (!session) {
          router.replace(`/login?next=/patients/${params.id}`)
          return
        }

        const res = await fetch(`/api/patients/${params.id}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        const payload = await res.json()
        if (!res.ok) throw new Error(payload.error ?? 'Failed to load patient.')

        setPatient(payload.data ?? null)
        setAppointments(payload.data?.appointments ?? [])
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load patient.')
      } finally {
        setLoading(false)
      }
    }

    run()
  }, [params.id, router])

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="mx-auto w-full max-w-5xl px-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Patient</h1>
            <p className="mt-1 text-sm text-gray-600">Profile and recent activity.</p>
          </div>
          <button
            type="button"
            onClick={() => router.push('/patients')}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Back
          </button>
        </div>

        {error ? (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        ) : null}

        {loading ? <p className="mt-6 text-sm text-gray-600">Loading...</p> : null}

        {!loading && patient ? (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1fr]">
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900">Details</h2>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">Name</dt>
                  <dd className="font-medium text-gray-900">{patient.full_name}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">Phone</dt>
                  <dd className="font-medium text-gray-900">{patient.phone}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">Email</dt>
                  <dd className="font-medium text-gray-900">{patient.email || '-'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">DOB</dt>
                  <dd className="font-medium text-gray-900">{patient.date_of_birth || '-'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">Gender</dt>
                  <dd className="font-medium text-gray-900">{patient.gender || '-'}</dd>
                </div>
              </dl>

              {patient.medical_notes || patient.allergies ? (
                <div className="mt-5">
                  <h3 className="text-sm font-semibold text-gray-900">Clinical Notes</h3>
                  {patient.allergies ? <p className="mt-2 text-sm text-gray-700">Allergies: {patient.allergies}</p> : null}
                  {patient.medical_notes ? <p className="mt-2 text-sm text-gray-700">{patient.medical_notes}</p> : null}
                </div>
              ) : null}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900">Recent Leads/Appointments</h2>
              {appointments.length === 0 ? (
                <p className="mt-4 text-sm text-gray-600">No linked items yet.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {appointments.map((a) => (
                    <div key={a.id} className="rounded-xl border border-gray-200 p-4">
                      <p className="text-sm font-semibold text-gray-900">{a.service}</p>
                      <p className="mt-1 text-sm text-gray-600">
                        Status: {a.status ?? 'new'} · {new Date(a.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}
      </div>
    </div>
  )
}

