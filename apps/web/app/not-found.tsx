import { Icon } from '@/components/icons'
import { ButtonLink } from '@/components/ui'

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-surface text-subtle shadow-card ring-1 ring-line">
        <Icon name="search" size={22} />
      </span>
      <h1 className="text-xl font-semibold tracking-[-0.02em]">Page not found</h1>
      <p className="mt-1.5 max-w-sm text-sm text-muted">This page does not exist, or it belongs to another workspace.</p>
      <ButtonLink href="/" variant="secondary" icon="arrowLeft" className="mt-5">
        Back to the overview
      </ButtonLink>
    </main>
  )
}
