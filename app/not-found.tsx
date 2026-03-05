import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-sm text-gray-600">The page you’re looking for doesn’t exist.</p>
      <Link className="rounded-lg border border-gray-300 px-4 py-2" href="/">
        Back to home
      </Link>
    </div>
  )
}
