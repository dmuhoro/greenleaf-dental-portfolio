'use client'

import { useEffect } from 'react'

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">This page hit an error</h1>
      <p className="text-sm text-gray-600">Try again or go back to the dashboard.</p>
      <div className="flex gap-3">
        <button
          className="rounded-lg bg-teal-600 px-4 py-2 text-white hover:bg-teal-700"
          onClick={() => reset()}
        >
          Retry
        </button>
        <a className="rounded-lg border border-gray-300 px-4 py-2" href="/dashboard">
          Back to dashboard
        </a>
      </div>
    </div>
  )
}
