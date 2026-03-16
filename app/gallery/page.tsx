'use client'

import Link from 'next/link'

export default function GalleryPage() {
  const images = [
    { title: 'Reception & Waiting Area', note: 'Warm, calm, and welcoming.' },
    { title: 'Treatment Room', note: 'Modern chair-side setup.' },
    { title: 'Sterilization Corner', note: 'Safety-first workflow.' },
    { title: 'Consultation Space', note: 'Private and comfortable.' },
    { title: 'X‑Ray & Imaging', note: 'Clear diagnostics.' },
    { title: 'Braces Clinic', note: 'Orthodontic care and follow-ups.' },
  ]

  return (
    <div className="min-h-screen bg-white">
      <header className="bg-white shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Clinic Gallery</h1>
            <p className="text-sm text-gray-600">A quick look at the spaces and standards patients experience.</p>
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
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {images.map((item) => (
            <div key={item.title} className="rounded-2xl border border-gray-200 bg-gray-50 p-4 shadow-sm">
              <div className="h-44 rounded-xl bg-gradient-to-br from-teal-100 to-blue-100" />
              <div className="mt-4">
                <h3 className="text-lg font-semibold text-gray-900">{item.title}</h3>
                <p className="mt-1 text-sm text-gray-600">{item.note}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border border-teal-200 bg-teal-50 p-6 text-center">
          <h2 className="text-xl font-bold text-teal-900">Ready to visit?</h2>
          <p className="mt-2 text-sm text-teal-800">Book a visit and experience a calm, professional dental team.</p>
          <Link
            href="/#booking"
            className="mt-4 inline-flex rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700"
          >
            Book Appointment
          </Link>
        </div>
      </main>
    </div>
  )
}
