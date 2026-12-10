import { describe, expect, it } from 'vitest'
import { dateRange, formatDay, platformName, relativeTime, sourceTypeName, stepLabel } from '../../apps/web/lib/format'

describe('web formatting helpers', () => {
  it('turns step names into readable labels', () => {
    expect(stepLabel('GenerateXDraft')).toBe('Generate X Draft')
    expect(stepLabel('GenerateLinkedInDraft')).toBe('Generate LinkedIn Draft')
    expect(stepLabel('TypefullyDraftSync')).toBe('Typefully Draft Sync')
  })

  it('names platforms and falls back to the raw key', () => {
    expect(platformName('x')).toBe('X')
    expect(platformName('linkedin')).toBe('LinkedIn')
    expect(platformName('mastodon')).toBe('mastodon')
  })

  it('formats relative times', () => {
    const now = Date.parse('2026-12-09T12:00:00Z')
    expect(relativeTime('2026-12-09T11:58:00Z', now)).toBe('2 minutes ago')
    expect(relativeTime('2026-12-08T12:00:00Z', now)).toBe('yesterday')
  })

  it('shows calendar days as entered, with no time-zone shift', () => {
    expect(formatDay('2026-12-01')).toBe('1 Dec 2026')
    expect(formatDay('2026-12-31')).toBe('31 Dec 2026')
    expect(dateRange('2026-12-01', '2026-12-31')).toBe('1 Dec 2026 – 31 Dec 2026')
    expect(dateRange('2026-12-01', null)).toBe('From 1 Dec 2026')
    expect(dateRange(null, '2026-12-31')).toBe('Until 31 Dec 2026')
    expect(dateRange(null, null)).toBe('No dates set')
  })

  it('names material source types', () => {
    expect(sourceTypeName('pdf')).toBe('PDF')
    expect(sourceTypeName('youtube')).toBe('YouTube')
    expect(sourceTypeName('other')).toBe('other')
  })
})
