import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DraftGeneratedSchema, GenerateJobSchema, MaterialJobSchema, PlatformSchema, TOPICS } from '../../services/ts/contracts'
import { repoRoot } from '../../services/ts/paths'

const spec = JSON.parse(fs.readFileSync(path.join(repoRoot(), 'contracts', 'topics.json'), 'utf8')) as {
  topics: Record<string, { required: string[] }>
  platforms: string[]
}

const schemaFor: Record<string, { shape: Record<string, unknown> }> = {
  [TOPICS.materialIngest]: MaterialJobSchema,
  [TOPICS.generate.linkedin]: GenerateJobSchema,
  [TOPICS.generate.x]: GenerateJobSchema,
  [TOPICS.draftGenerated]: DraftGeneratedSchema,
}

describe('queue topic contracts (contracts/topics.json)', () => {
  it('lists exactly the topics the TypeScript steps use', () => {
    const used = [TOPICS.materialIngest, TOPICS.draftGenerated, ...Object.values(TOPICS.generate)]
    expect(Object.keys(spec.topics).sort()).toEqual(used.sort())
  })

  it.each(Object.keys(spec.topics))('%s has the required fields', (topic) => {
    expect(Object.keys(schemaFor[topic]!.shape).sort()).toEqual([...spec.topics[topic]!.required].sort())
  })

  it('agrees on the platforms', () => {
    expect([...PlatformSchema.options].sort()).toEqual([...spec.platforms].sort())
  })
})
