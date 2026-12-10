import { describe, expect, it, vi } from 'vitest'
import { TypefullyClient, TypefullyError, buildDraftPayload } from '../../services/ts/integrations/typefully'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function client(fetchImpl: typeof fetch) {
  return new TypefullyClient({ apiKey: 'tf-test-key', socialSetId: '12345', fetchImpl })
}

describe('buildDraftPayload', () => {
  it('builds an X thread as one post per entry, with no publish time', () => {
    const payload = buildDraftPayload({ platform: 'x', posts: [' first ', 'second', '  '], title: 'Launch' })
    expect(payload).toEqual({
      platforms: { x: { enabled: true, posts: [{ text: 'first', media_ids: [] }, { text: 'second', media_ids: [] }] } },
      draft_title: 'Launch',
    })
    expect(payload).not.toHaveProperty('publish_at')
  })

  it('builds a LinkedIn draft as a single post', () => {
    expect(buildDraftPayload({ platform: 'linkedin', posts: ['Hello'] })).toEqual({
      platforms: { linkedin: { enabled: true, posts: [{ text: 'Hello', media_ids: [] }] } },
    })
    expect(() => buildDraftPayload({ platform: 'linkedin', posts: ['a', 'b'] })).toThrow(TypefullyError)
  })

  it('puts images on the first post only', () => {
    const payload = buildDraftPayload({ platform: 'x', posts: ['a', 'b'], mediaIds: ['m1', 'm2'] })
    expect(payload.platforms).toEqual({ x: { enabled: true, posts: [{ text: 'a', media_ids: ['m1', 'm2'] }, { text: 'b', media_ids: [] }] } })
  })

  it('rejects empty and oversized drafts', () => {
    expect(() => buildDraftPayload({ platform: 'x', posts: ['', ' '] })).toThrow(/at least one/)
    expect(() => buildDraftPayload({ platform: 'x', posts: Array.from({ length: 51 }, () => 'p') })).toThrow(/at most 50/)
  })
})

describe('TypefullyClient', () => {
  it('posts to the v2 social-set drafts endpoint with a bearer key', async () => {
    const fetchImpl = vi.fn(async () => json(201, { id: 987, status: 'draft', private_url: 'https://typefully.com/d/987' }))
    const draft = await client(fetchImpl as unknown as typeof fetch).createDraft({ platform: 'x', posts: ['hi'] })

    expect(draft).toEqual({ id: 987, status: 'draft', privateUrl: 'https://typefully.com/d/987' })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.typefully.com/v2/social-sets/12345/drafts')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tf-test-key')
    expect(JSON.parse(init.body as string)).toEqual({ platforms: { x: { enabled: true, posts: [{ text: 'hi', media_ids: [] }] } } })
  })

  it('maps 4xx errors as safe to retry, without echoing the key', async () => {
    const fetchImpl = async () => json(422, { error: { code: 'validation_error', message: 'Post too long' } })
    const err = await client(fetchImpl as unknown as typeof fetch)
      .createDraft({ platform: 'x', posts: ['hi'] })
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(TypefullyError)
    expect(err).toMatchObject({ status: 422, code: 'validation_error', safeToRetry: true })
    expect((err as Error).message).toContain('Post too long')
    expect((err as Error).message).not.toContain('tf-test-key')
  })

  it('treats 5xx and network failures as possibly created (not safe to retry)', async () => {
    const server = await client((async () => json(502, {})) as unknown as typeof fetch)
      .createDraft({ platform: 'x', posts: ['hi'] })
      .catch((e: unknown) => e)
    expect(server).toMatchObject({ status: 502, safeToRetry: false })

    const network = await client((async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch)
      .createDraft({ platform: 'x', posts: ['hi'] })
      .catch((e: unknown) => e)
    expect(network).toMatchObject({ code: 'network_error', safeToRetry: false })
  })

  it('treats a failed update as safe to repeat', async () => {
    const err = await client((async () => json(502, {})) as unknown as typeof fetch)
      .updateDraft(7, { platform: 'x', posts: ['hi'] })
      .catch((e: unknown) => e)
    expect(err).toMatchObject({ status: 502, safeToRetry: true })
  })

  it('refuses unsafe file names and non-https upload URLs', async () => {
    const fetchImpl = vi.fn(async () => json(201, { media_id: 'm', upload_url: 'http://169.254.169.254/x' }))
    const c = client(fetchImpl as unknown as typeof fetch)
    await expect(c.uploadMedia({ fileName: '../x.png', altText: '', data: new Uint8Array() })).rejects.toMatchObject({ code: 'invalid_file_name' })
    expect(fetchImpl).not.toHaveBeenCalled()
    await expect(c.uploadMedia({ fileName: 'a.png', altText: '', data: new Uint8Array() })).rejects.toMatchObject({ code: 'unexpected_response' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('gives up waiting for an image that stays in processing', async () => {
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return json(201, { media_id: 'm', upload_url: 'https://up.example.com/m' })
      if (init?.method === 'PUT') return new Response(null, { status: 204 })
      return json(200, { media_id: 'm', status: 'processing' })
    })
    const c = new TypefullyClient({
      apiKey: 'k',
      socialSetId: '1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      mediaReadyTimeoutMs: 5_000,
      sleep: async (ms) => {
        now += ms
      },
    })
    await expect(c.uploadMedia({ fileName: 'a.png', altText: '', data: new Uint8Array([1]) })).rejects.toMatchObject({ code: 'media_timeout' })
    vi.restoreAllMocks()
  })

  it('requires a numeric social set id', () => {
    expect(() => new TypefullyClient({ apiKey: 'k', socialSetId: '../drafts' })).toThrow(/numeric/)
  })
})
