import { Wordmark } from '@/components/brand'
import { Icon } from '@/components/icons'
import { ButtonLink, Eyebrow } from '@/components/ui'

export default function NotFound() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-canvas">
      <div aria-hidden className="pointer-events-none absolute inset-0 glow-lime-faint bg-no-repeat" />
      <header className="relative mx-auto max-w-[78rem] px-5 pt-6 sm:px-8">
        <Wordmark />
      </header>
      <main className="relative flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
        <Eyebrow>Error 404</Eyebrow>
        <h1 className="mt-6 text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.05em] text-ink sm:text-[3.25rem]">Page not found</h1>
        <p className="mt-3 max-w-md text-base leading-relaxed text-muted">This page does not exist, or it belongs to another workspace.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/overview" size="lg" icon="arrowLeft">
            Back to the overview
          </ButtonLink>
          <ButtonLink href="/create" size="lg" variant="secondary">
            <Icon name="plus" size={16} />
            Create content
          </ButtonLink>
        </div>
      </main>
    </div>
  )
}
