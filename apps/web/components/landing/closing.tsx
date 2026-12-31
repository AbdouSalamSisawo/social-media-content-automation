import Image from 'next/image'
import Link from 'next/link'
import { Wordmark } from '../brand'
import { Icon } from '../icons'
import { buttonClass } from '../ui'
import reviewMobileShot from '../../public/landing/review-mobile.webp'
import { Container, SectionIntro } from './primitives'

export const REPO_URL = 'https://github.com/AbdouSalamSisawo/social-media-content-automation'

export const FAQ: Array<{ q: string; a: string }> = [
  {
    q: 'Does the studio post to LinkedIn or X for me?',
    a: 'No. When you approve a draft, it is saved to Typefully as an unscheduled draft, with its images. You schedule or publish it from Typefully. The studio never posts on its own.',
  },
  {
    q: 'How does it keep drafts accurate?',
    a: 'The imported source is the only material the AI is given, and it is told not to add statistics, quotes or claims the source does not support. No model is perfect, so every draft also waits for you to read it beside its source and approve it.',
  },
  {
    q: 'Which AI models does it use?',
    a: 'OpenAI, with your own API key, or a local model through Ollama. With Ollama, your sources and drafts stay on your own machine.',
  },
  {
    q: 'What sources can I bring?',
    a: 'A web page link, pasted text between 50 and 100,000 characters, a PDF of up to 25 MB, or a YouTube video. PDFs need a text layer, since scanned pages are not read yet, and YouTube videos need published captions.',
  },
  {
    q: 'Can it schedule posts or show analytics?',
    a: 'Not today. Scheduling happens in Typefully, and the studio does not track how posts perform. It focuses on getting a draft from your source to an approved state.',
  },
  {
    q: 'Who can sign in?',
    a: 'Each studio has one owner account, created on the server during setup. There is no public sign-up, so the sign-in page is for the person who runs the studio.',
  },
  {
    q: 'Where is my data kept?',
    a: 'In your own PostgreSQL database, with uploads on the server’s disk or in S3-compatible storage. Integration tokens are encrypted with a key only your server holds.',
  },
  {
    q: 'How do I set it up?',
    a: 'Run it with Docker Compose on any server, including free hosting tiers. The setup guide on GitHub walks through the environment file, the owner account and a domain with HTTPS.',
  },
]

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24 bg-surface py-20 sm:py-28">
      <Container>
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <div className="reveal lg:sticky lg:top-28 lg:self-start">
            <SectionIntro id="faq-title" align="left" eyebrow="FAQ" title="Questions, answered plainly" lede="What the studio does today, and what it leaves to you." />
            <a href={`${REPO_URL}#readme`} rel="noreferrer" className={buttonClass({ variant: 'secondary', className: 'mt-8' })}>
              Read the documentation
              <Icon name="external" size={14} />
            </a>
          </div>
          <div className="reveal divide-y divide-line rounded-panel border border-line bg-raised px-5 sm:px-7">
            {FAQ.map((item) => (
              <details key={item.q} className="group py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-control py-4 text-left text-[0.9375rem] font-semibold tracking-[-0.01em] text-ink transition-colors hover:text-accent [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface text-muted transition-transform duration-200 group-open:rotate-45">
                    <Icon name="plus" size={14} />
                  </span>
                </summary>
                <p className="pr-10 pb-5 text-[0.9375rem] leading-relaxed text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </Container>
    </section>
  )
}

export function ClosingCta() {
  return (
    <section aria-labelledby="cta-title" className="py-20 sm:py-24">
      <Container>
        <div className="reveal relative overflow-hidden rounded-panel bg-lime px-6 py-12 sm:px-12 sm:py-16">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(36rem_20rem_at_100%_100%,rgb(56_161_0/0.55),transparent_70%),radial-gradient(30rem_18rem_at_0%_0%,rgb(255_255_255/0.45),transparent_70%)]" />
          <div className="relative grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <div className="text-center lg:text-left">
              <h2 id="cta-title" className="text-[2rem] leading-[1.05] font-semibold tracking-[-0.045em] text-ink sm:text-[2.875rem]">
                Bring one source. Approve only what you would post.
              </h2>
              <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-ink/75 lg:mx-0">
                Sign in to your studio, or set one up on your own server with the guide on GitHub.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
                <Link href="/login" className={buttonClass({ size: 'lg', className: 'w-full sm:w-auto' })}>
                  Get started
                  <Icon name="chevronRight" size={16} />
                </Link>
                <a href={`${REPO_URL}/blob/main/docs/deployment.md`} rel="noreferrer" className={buttonClass({ size: 'lg', variant: 'inverse', className: 'w-full sm:w-auto' })}>
                  Read the setup guide
                </a>
              </div>
            </div>
            <div aria-hidden className="relative mx-auto hidden h-[22rem] w-full max-w-[20rem] sm:block">
              <div className="absolute top-6 left-0 w-[13rem] -rotate-6 overflow-hidden rounded-[1.75rem] border-[6px] border-ink bg-ink shadow-raised">
                <Image src={reviewMobileShot} alt="" sizes="208px" className="h-auto w-full rounded-[1.25rem]" />
              </div>
              <div className="absolute right-0 bottom-6 w-[13rem] rotate-3 rounded-card border border-line bg-surface p-4 shadow-raised">
                <p className="text-xs font-medium text-muted">X thread · 5 posts</p>
                <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink">We tracked every pull request for 6 months. Small PRs were reviewed 4x faster.</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-subtle">80 / 280</span>
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-lime px-2.5 text-xs font-medium text-ink">
                    <Icon name="check" size={12} strokeWidth={2.5} />
                    Approve
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Container>
    </section>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-line bg-surface">
      <Container className="grid grid-cols-2 gap-10 py-12 lg:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,0.6fr))]">
        <div className="col-span-2 lg:col-span-1">
          <Wordmark />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
            Turn your sources into LinkedIn posts and X threads that say only what the source says, and that you approve.
          </p>
        </div>
        <nav aria-label="Product">
          <p className="text-sm font-semibold text-ink">Product</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {[
              ['#how-it-works', 'How it works'],
              ['#features', 'Features'],
              ['#formats', 'Platforms and formats'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <li key={href}>
                <a href={href} className="text-muted transition-colors hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Studio">
          <p className="text-sm font-semibold text-ink">Studio</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <Link href="/login" className="text-muted transition-colors hover:text-ink">
                Sign in
              </Link>
            </li>
            <li>
              <a href={`${REPO_URL}/blob/main/docs/deployment.md`} rel="noreferrer" className="text-muted transition-colors hover:text-ink">
                Setup guide
              </a>
            </li>
            <li>
              <a href={`${REPO_URL}/blob/main/docs/deploy-free.md`} rel="noreferrer" className="text-muted transition-colors hover:text-ink">
                Free hosting guide
              </a>
            </li>
            <li>
              <a href={REPO_URL} rel="noreferrer" className="text-muted transition-colors hover:text-ink">
                Source code
              </a>
            </li>
          </ul>
        </nav>
      </Container>
      <Container className="flex flex-col gap-2 border-t border-line py-6 text-[0.8125rem] text-subtle sm:flex-row sm:items-center sm:justify-between">
        <p>Content Studio. Self-hosted.</p>
        <p className="flex items-center gap-1.5">
          <Icon name="lock" size={13} />
          Nothing is posted automatically.
        </p>
      </Container>
    </footer>
  )
}
