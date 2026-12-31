import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '../icons'
import { AiChip, Badge, Eyebrow, PlatformBadge, buttonClass } from '../ui'
import overviewShot from '../../public/landing/overview.webp'
import { BrowserFrame, Container } from './primitives'

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative pt-14 sm:pt-20 lg:pt-24">
      <Container className="text-center">
        <div className="rise">
          <Eyebrow>Source-grounded drafts, approved by you</Eyebrow>
        </div>
        <h1
          id="hero-title"
          className="rise mx-auto mt-6 max-w-4xl text-[2.625rem] leading-[1] font-semibold tracking-[-0.055em] text-ink [--rise-delay:60ms] sm:text-[4rem] lg:text-[4.75rem]"
        >
          Social posts that only say what your source says
        </h1>
        <p className="rise mx-auto mt-6 max-w-2xl text-[1.0625rem] leading-relaxed text-muted [--rise-delay:120ms] sm:text-lg">
          Bring an article, a PDF, a YouTube video or your own notes. Content Studio writes a LinkedIn post and an X thread from that
          source alone, and nothing leaves the studio until you approve it.
        </p>
        <div className="rise mt-9 flex flex-col items-center justify-center gap-3 [--rise-delay:180ms] sm:flex-row">
          <Link href="/login" className={buttonClass({ size: 'lg', className: 'w-full sm:w-auto' })}>
            Get started
            <Icon name="chevronRight" size={16} />
          </Link>
          <a href="#how-it-works" className={buttonClass({ size: 'lg', variant: 'secondary', className: 'w-full sm:w-auto' })}>
            See how it works
          </a>
        </div>
        <p className="rise mt-5 flex items-center justify-center gap-2 text-[0.8125rem] text-subtle [--rise-delay:220ms]">
          <Icon name="shield" size={14} />
          Self-hosted, with one owner account. Your keys and your data stay on your server.
        </p>
      </Container>

      <div className="relative mt-14 sm:mt-20">
        {/* The lime glow sits behind the lower half of the screenshot. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-10 -bottom-24 bg-[radial-gradient(48rem_26rem_at_88%_62%,rgb(106_230_25/0.42),transparent_70%),radial-gradient(34rem_20rem_at_10%_80%,rgb(106_230_25/0.18),transparent_70%)]" />
        <Container className="relative">
          <div className="rise relative mx-auto max-w-[68rem] [--rise-delay:260ms]">
            <BrowserFrame path="/overview">
              <Image
                src={overviewShot}
                alt="The studio overview: four summary cards, a review queue with two drafts waiting, and the studio setup checklist"
                priority
                sizes="(min-width: 1120px) 1088px, 100vw"
                className="h-auto w-full"
              />
            </BrowserFrame>

            {/* Real studio components, floated over the screenshot on wide screens. */}
            <div aria-hidden className="absolute top-[38%] -left-3 hidden xl:-left-10 w-[17.5rem] rounded-card border border-line bg-surface p-4 text-left shadow-raised lg:block">
              <div className="flex items-center gap-3">
                <PlatformBadge platform="linkedin" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">LinkedIn post</p>
                  <p className="text-xs text-muted">Written only from this source</p>
                </div>
              </div>
              <p className="mt-3 text-[0.8125rem] leading-relaxed text-ink/80">
                PRs under 200 changed lines were reviewed in a median of 7 hours. Larger ones waited 30.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <AiChip model="gpt-4.1-mini" />
                <Badge tone="success">Approved</Badge>
              </div>
            </div>

            <div aria-hidden className="absolute -right-3 bottom-[14%] hidden xl:-right-8 w-[16rem] rounded-card border border-line bg-surface p-4 text-left shadow-raised lg:block">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-lime px-2.5 text-xs font-medium text-ink">
                  <Icon name="send" size={12} />
                  Synced
                </span>
                <span className="text-xs text-muted">to Typefully</span>
              </div>
              <p className="mt-3 text-[0.8125rem] leading-relaxed text-ink/80">Saved as an unscheduled draft, with its images.</p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-subtle">
                <Icon name="lock" size={12} />
                Nothing is posted automatically
              </p>
            </div>
          </div>
        </Container>
      </div>
    </section>
  )
}
