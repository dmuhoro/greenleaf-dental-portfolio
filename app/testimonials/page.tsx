'use client'

import Link from 'next/link'

export default function TestimonialsPage() {
  const testimonials = [
    {
      name: 'Sarah M.',
      note: '“The booking was smooth and the reminders helped me show up on time. Great care.”',
    },
    {
      name: 'Daniel K.',
      note: '“Friendly staff, clear treatment plan, and I appreciated the follow‑up message.”',
    },
    {
      name: 'James O.',
      note: '“Clean clinic, professional team, and the check‑up felt easy.”',
    },
    {
      name: 'Faith N.',
      note: '“They explained everything clearly. The appointment ran right on schedule.”',
    },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Patient Testimonials</h1>
            <p className="text-sm text-gray-600">Real experiences from patients who trusted our care.</p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Back to Home
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-10">
        <div className="grid gap-6 md:grid-cols-2">
          {testimonials.map((t) => (
            <div key={t.name} className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <p className="text-gray-700">{t.note}</p>
              <p className="mt-4 text-sm font-semibold text-teal-700">— {t.name}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border border-blue-200 bg-blue-50 p-6 text-center">
          <h2 className="text-xl font-bold text-blue-900">Want the same experience?</h2>
          <p className="mt-2 text-sm text-blue-800">Book an appointment and we’ll take care of the rest.</p>
          <Link
            href="/#booking"
            className="mt-4 inline-flex rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Book Appointment
          </Link>
        </div>
      </main>
    </div>
  )
}
