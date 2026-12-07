import { z } from 'zod'

export const ScrapeArticleInputSchema = z.object({
  requestId: z.string().min(1),
  url: z.string().url(),
  timestamp: z.number().int(),
  workspaceId: z.string().optional(),
  campaignId: z.string().nullable().optional(),
})

export const GenerateContentInputSchema = z.object({
  requestId: z.string().min(1),
  url: z.string().url(),
  title: z.string().min(1),
  content: z.string().min(1),
  timestamp: z.number().int(),
  metadata: z.record(z.unknown()).optional(),
  workspaceId: z.string().optional(),
  campaignId: z.string().nullable().optional(),
})

export const LinkedInContentSchema = z.object({
  post: z.string().min(1).optional(),
  text: z.string().min(1).optional(),
  characterCount: z.number().int().optional(),
})

export const TwitterThreadItemSchema = z.object({
  tweetNumber: z.number().int().optional(),
  content: z.string().min(1),
})

export const TwitterContentSchema = z.object({
  thread: z.array(TwitterThreadItemSchema).optional(),
  totalTweets: z.number().int().optional(),
  text: z.string().min(1).optional(),
})

export const ScheduleDraftInputSchema = z.object({
  requestId: z.string().min(1),
  url: z.string().url(),
  title: z.string(),
  content: z.record(z.unknown()),
  generatedAt: z.string(),
  originalUrl: z.string(),
  provider: z.string().optional(),
  model: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
})

export const MaterialSourceTypeSchema = z.enum(['url', 'text', 'pdf', 'youtube', 'image', 'video'])

export const MaterialIngestEventSchema = z.object({
  materialId: z.string().min(1),
  workspaceId: z.string().min(1),
  ownerUserId: z.string().min(1),
  campaignId: z.string().nullable().optional(),
  sourceType: MaterialSourceTypeSchema,
  sourceUrl: z.string().nullable().optional(),
  rawText: z.string().nullable().optional(),
  storageKey: z.string().nullable().optional(),
  mimeType: z.string().nullable().optional(),
  fileName: z.string().nullable().optional(),
})

export type ScrapeArticleInput = z.infer<typeof ScrapeArticleInputSchema>
export type GenerateContentInput = z.infer<typeof GenerateContentInputSchema>
export type ScheduleDraftInput = z.infer<typeof ScheduleDraftInputSchema>
export type MaterialIngestEvent = z.infer<typeof MaterialIngestEventSchema>

export function formatLinkedInContentForTypefully(content: Record<string, unknown>): string {
  const parsed = LinkedInContentSchema.safeParse(content)
  if (parsed.success) {
    const body = parsed.data.post ?? parsed.data.text
    if (body && body.trim().length > 0) {
      return body.trim()
    }
  }
  throw new Error('Invalid LinkedIn content payload: expected content.post or content.text')
}

export function formatTwitterContentForTypefully(content: Record<string, unknown>): string {
  const parsed = TwitterContentSchema.safeParse(content)
  if (parsed.success) {
    if (parsed.data.thread && parsed.data.thread.length > 0) {
      return parsed.data.thread.map((tweet) => tweet.content.trim()).join('\n\n\n\n')
    }
    if (parsed.data.text && parsed.data.text.trim().length > 0) {
      return parsed.data.text.trim()
    }
  }
  throw new Error('Invalid Twitter content payload: expected content.thread[] or content.text')
}
