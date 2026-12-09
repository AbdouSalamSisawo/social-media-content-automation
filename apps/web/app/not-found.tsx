import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 px-4 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="text-sm text-muted">This page does not exist, or it belongs to another workspace.</p>
      <Link href="/" className="mt-2 text-sm text-accent hover:underline">
        Back to the overview
      </Link>
    </main>
  )
}
