import Image, { type StaticImageData } from 'next/image'
import type { ReactNode } from 'react'
import { Icon, type IconName } from '../icons'
import { Badge, IconTile, PlatformBadge } from '../ui'
import campaignShot from '../../public/landing/campaign.webp'
import createShot from '../../public/landing/create.webp'
import reviewShot from '../../public/landing/review.webp'
import { Container, SectionIntro } from './primitives'

/** A screenshot cropped to the part of the page a feature is about. */
function Shot({ src, alt, position = 'top left' }: { src: StaticImageData; alt: string; position?: string }) {
  return (
    <div className="overflow-hidden rounded-[1rem] border border-white/80 bg-surface shadow-raised">
      <Image
        src={src}
        alt={alt}
        sizes="(min-width: 1024px) 640px, 100vw"
        className="aspect-[16/10] h-auto w-full object-cover"
        style={{ objectPosition: position }}
      />
    </div>
  )
}

function Feature({
  icon,
  title,
  body,
  points,
  children,
}: {
  icon: IconName
  title: string
  body: string
  points: string[]
  children: ReactNode
}) {
  return (
    <article className="reveal overflow-hidden rounded-panel border border-line bg-surface shadow-card">
      <div className="panel-lime p-4 sm:p-6">{children}</div>
      <div className="p-6 sm:p-7">
        <div className="flex items-center gap-3">
          <IconTile name={icon} />
          <h3 className="text-lg font-semibold tracking-[-0.025em] text-ink">{title}</h3>
        </div>
        <div className="mt-4 grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] sm:gap-8">
          <p className="text-[0.9375rem] leading-relaxed text-muted">{body}</p>
          <ul className="space-y-2 text-sm text-ink/85">
          {points.map((point) => (
            <li key={point} className="flex gap-2.5">
              <Icon aria-hidden name="check" size={15} strokeWidth={2.25} className="mt-0.5 shrink-0 text-accent" />
              {point}
            </li>
          ))}
          </ul>
        </div>
      </div>
    </article>
  )
}

const LIBRARY = [
  { icon: 'youtube' as const, title: 'How we run on-call without burning out', meta: 'YouTube · 14 min of captions' },
  { icon: 'pdf' as const, title: 'Cloud cost case study (Q2)', meta: 'PDF · 12 pages' },
  { icon: 'text' as const, title: 'Notes: 2026 hiring retrospective', meta: 'Pasted text' },
]

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-24 py-20 sm:py-28">
      <Container>
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionIntro
              id="features-title"
              align="left"
              eyebrow="Features"
              title="Everything between the source and the approved post"
              lede="Built around the review, because that is where your name goes on the post."
            />
            <ul className="mt-8 hidden space-y-1 lg:block">
              {['Draft review', 'Create', 'Campaigns', 'Source and media libraries'].map((name, i) => (
                <li key={name} className="flex items-center gap-3 text-sm text-muted">
                  <span className="font-mono text-xs text-subtle">0{i + 1}</span>
                  {name}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-6">
            <Feature
              icon="eye"
              title="Review each draft beside its source"
              body="Drafts are shown as they will look on LinkedIn and X, with a character count, the model that wrote them, and the source they came from in the side panel."
              points={['Edit, approve, reject or withdraw approval', 'Every edit is saved as a new revision', 'Attach images, with a warning when alt text is missing']}
            >
              <Shot src={reviewShot} alt="Draft review: a LinkedIn post preview marked approved and synced to Typefully, with the source details beside it" />
            </Feature>

            <Feature
              icon="plus"
              title="Start from what you already have"
              body="Choose a source, pick the platforms, and optionally file it under a campaign. The studio imports the text first, then writes from it."
              points={['Web pages, imported with Firecrawl', 'PDFs with a text layer, up to 25 MB', 'YouTube videos with published captions']}
            >
              <Shot src={createShot} alt="The create page: choose a source type, pick LinkedIn and X, and file it under a campaign" position="top center" />
            </Feature>

            <Feature
              icon="campaigns"
              title="Keep related work in campaigns"
              body="Group the sources for one launch or series under a campaign, and see how many drafts are written, waiting and approved at a glance."
              points={['A brief, objectives, dates and platforms', 'Sources and their drafts move together', 'Archive a campaign when it is done']}
            >
              <Shot src={campaignShot} alt="A campaign page with source and draft counts, its sources, its drafts and the campaign brief" />
            </Feature>

            <Feature
              icon="sources"
              title="A library for sources and images"
              body="Every source keeps its imported text and its import progress. Uploaded images live in a media library you can reuse across drafts."
              points={['Search and filter sources by type and status', 'Retry a failed import or add it another way', 'Write alt text once, reuse the image anywhere']}
            >
              <div aria-hidden className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                <div className="rounded-[1rem] border border-white/80 bg-surface p-2 shadow-raised">
                  {LIBRARY.map((item) => (
                    <div key={item.title} className="flex items-center gap-3 rounded-[0.75rem] p-2.5">
                      <IconTile name={item.icon} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.8125rem] font-medium text-ink">{item.title}</p>
                        <p className="text-xs text-muted">{item.meta}</p>
                      </div>
                      <Badge tone="success">Ready</Badge>
                    </div>
                  ))}
                </div>
                <div className="rounded-[1rem] border border-white/80 bg-surface p-3 shadow-raised">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="aspect-square rounded-[0.625rem] bg-gradient-to-br from-[#3a3da3] to-[#6d6ff0]" />
                    <div className="grid aspect-square place-items-center rounded-[0.625rem] border border-line bg-raised">
                      <svg viewBox="0 0 60 40" className="w-3/4">
                        <path d="M2,8 L14,14 L26,18 L38,28 L50,31 L58,34" fill="none" stroke="#38a100" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <PlatformBadge platform="linkedin" size="sm" />
                    <span className="text-xs text-muted">2 of 20 images</span>
                  </div>
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">
                    <Icon name="warning" size={12} />
                    No alt text
                  </p>
                </div>
              </div>
            </Feature>
          </div>
        </div>
      </Container>
    </section>
  )
}
