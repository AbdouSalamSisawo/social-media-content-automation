// Queue topic contracts shared with the Python steps (services/py/contracts.py).
// Messages carry IDs only: material text and drafts are read from PostgreSQL,
// so a message never holds content or secrets. contracts/topics.json lists the
// topics and required fields; tests in both languages check against it.
//
// iii queues are competing consumers: each message goes to ONE subscriber.
// Work that must happen once per platform therefore gets one topic per
// platform, never several steps on a shared topic.

import { z } from 'zod'

export const PlatformSchema = z.enum(['linkedin', 'x'])
export type GenerationPlatform = z.infer<typeof PlatformSchema>

export const TOPICS = {
  materialIngest: 'content.material.ingest',
  generate: { linkedin: 'content.generate.linkedin', x: 'content.generate.x' },
  draftGenerated: 'content.draft.generated',
} as const satisfies { generate: Record<GenerationPlatform, string> } & Record<string, unknown>

export const generateTopic = (platform: GenerationPlatform) => TOPICS.generate[platform]

const id = z.string().min(1).max(64)

/** A material to import; generation is queued for each platform afterwards. */
export const MaterialJobSchema = z.object({
  workspaceId: id,
  userId: id,
  materialId: id,
  platforms: z.array(PlatformSchema).min(1),
})

/** One draft to generate. The platform is implied by the topic and repeated here. */
export const GenerateJobSchema = z.object({
  workspaceId: id,
  userId: id,
  materialId: id,
  platform: PlatformSchema,
})

export const DraftGeneratedSchema = z.object({
  workspaceId: id,
  draftId: id,
})

export type MaterialJob = z.infer<typeof MaterialJobSchema>
export type GenerateJob = z.infer<typeof GenerateJobSchema>
export type DraftGenerated = z.infer<typeof DraftGeneratedSchema>
