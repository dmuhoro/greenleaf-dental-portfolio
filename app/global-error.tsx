'use client'

import { useEffect } from 'react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Log to console for now; replace with error reporting later.
    console.error(error)
  }, [error])

  return (
    <html lang="en">
      <body className="min-h-screen bg-gray-50 text-gray-900">
        <div className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p className="text-sm text-gray-600">
            An unexpected error occurred. You can retry or return to the homepage.
          </p>
          <div className="flex gap-3">
            <button
              className="rounded-lg bg-teal-600 px-4 py-2 text-white hover:bg-teal-700"
              onClick={() => reset()}
            >
              Try again
            </button>
            <a className="rounded-lg border border-gray-300 px-4 py-2" href="/">
              Go home
            </a>
          </div>
        </div>
      </body>
    </html>
  )
}
