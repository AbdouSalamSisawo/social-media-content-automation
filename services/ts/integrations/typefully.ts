// Typefully API v2 client: unscheduled drafts and the images posted with them.
//
// POST /v2/social-sets/{social_set_id}/drafts creates a draft with a
// per-platform `platforms` object; PATCH .../drafts/{id} updates the platforms
// it is given. Leaving out publish_at saves a draft that Typefully will not
// post; scheduling and publishing go through the approval flow, not this
// client. Typefully supports X and LinkedIn here; Facebook and Instagram use
// native connectors.
//
// Images: POST .../media/upload returns a media id and a presigned URL. The
// file goes to that URL as a bare PUT (any extra header breaks the signature),
// then GET .../media/{id} reports processing, ready or failed. Alt text is
// copied into a draft when the media is attached, so it is set first.

export const TYPEFULLY_BASE_URL = 'https://api.typefully.com'
const MAX_POSTS_PER_PLATFORM = 50

export type TypefullyPlatform = 'x' | 'linkedin'

export interface TypefullyDraftInput {
  platform: TypefullyPlatform
  /** One entry per post: a single LinkedIn post, or each post of an X thread. */
  posts: string[]
  title?: string
  tags?: string[]
  /** Typefully media ids, posted with the first post. */
  mediaIds?: string[]
}

export interface TypefullyDraft {
  id: number
  status: string | null
  privateUrl: string | null
}

export interface TypefullyMediaInput {
  /** Letters, digits, hyphens, underscores, periods and parentheses, with an image extension. */
  fileName: string
  altText: string
  data: Uint8Array
}

export class TypefullyError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly code: string | null,
    /** True only when the request certainly did not create a draft and may be sent again. */
    readonly safeToRetry: boolean,
  ) {
    super(message)
    this.name = 'TypefullyError'
  }
}

export function buildDraftPayload(input: TypefullyDraftInput): Record<string, unknown> {
  const posts = input.posts.map((text) => text.trim()).filter((text) => text.length > 0)
  if (!posts.length) throw new TypefullyError('A draft needs at least one non-empty post', null, 'empty_draft', false)
  if (posts.length > MAX_POSTS_PER_PLATFORM) {
    throw new TypefullyError(`Typefully accepts at most ${MAX_POSTS_PER_PLATFORM} posts per platform`, null, 'too_many_posts', false)
  }
  if (input.platform === 'linkedin' && posts.length !== 1) {
    throw new TypefullyError('A LinkedIn draft is a single post', null, 'invalid_linkedin_draft', false)
  }

  const mediaIds = input.mediaIds ?? []
  const payload: Record<string, unknown> = {
    platforms: {
      [input.platform]: {
        enabled: true,
        // Sent even when empty, so an update removes images that were taken off.
        posts: posts.map((text, i) => ({ text, media_ids: i === 0 ? mediaIds : [] })),
      },
    },
  }
  if (input.title) payload.draft_title = input.title.slice(0, 200)
  if (input.tags?.length) payload.tags = input.tags
  return payload
}

interface ClientOptions {
  apiKey: string
  socialSetId: string
  baseUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
  /** How long to wait for Typefully to process an uploaded image. */
  mediaReadyTimeoutMs?: number
  /** Waits between status checks; replaceable in tests. */
  sleep?: (ms: number) => Promise<void>
}

const SAFE_FILE_NAME = /^[A-Za-z0-9._()-]{1,200}\.(jpe?g|png|webp|gif)$/i

export class TypefullyClient {
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private readonly sleep: (ms: number) => Promise<void>

  constructor(private readonly options: ClientOptions) {
    if (!options.apiKey) throw new Error('Typefully API key is required')
    if (!/^\d+$/.test(options.socialSetId)) throw new Error('TYPEFULLY_SOCIAL_SET_ID must be a numeric social set id')
    this.baseUrl = (options.baseUrl ?? TYPEFULLY_BASE_URL).replace(/\/+$/, '')
    this.timeoutMs = options.timeoutMs ?? 15_000
    this.fetchImpl = options.fetchImpl ?? fetch
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  }

  /** Creates a draft. A failure without a response may still have created it (safeToRetry false). */
  async createDraft(input: TypefullyDraftInput): Promise<TypefullyDraft> {
    const data = await this.request('POST', '/drafts', buildDraftPayload(input), { idempotent: false })
    return draftFrom(data)
  }

  /** Replaces the text, title and images of a draft this client created. Safe to repeat. */
  async updateDraft(draftId: number, input: TypefullyDraftInput): Promise<TypefullyDraft> {
    const data = await this.request('PATCH', `/drafts/${draftId}`, buildDraftPayload(input), { idempotent: true })
    return draftFrom(data)
  }

  /** Uploads an image and waits until Typefully can attach it. Returns the media id. */
  async uploadMedia(input: TypefullyMediaInput): Promise<string> {
    if (!SAFE_FILE_NAME.test(input.fileName)) {
      throw new TypefullyError('The image file name is not accepted by Typefully', null, 'invalid_file_name', true)
    }
    const created = await this.request(
      'POST',
      '/media/upload',
      { file_name: input.fileName, alt_text: input.altText || null },
      { idempotent: true },
    )
    const mediaId = created?.media_id
    const uploadUrl = created?.upload_url
    if (typeof mediaId !== 'string' || typeof uploadUrl !== 'string' || !uploadUrl.startsWith('https://')) {
      throw new TypefullyError('Typefully returned an unexpected upload response', null, 'unexpected_response', true)
    }

    let put: Response
    try {
      // Raw bytes only: the presigned URL rejects requests with extra headers.
      put = await this.fetchImpl(uploadUrl, {
        method: 'PUT',
        body: input.data,
        signal: AbortSignal.timeout(Math.max(this.timeoutMs, 60_000)),
      })
    } catch {
      throw new TypefullyError('Uploading the image to Typefully could not be completed', null, 'network_error', true)
    }
    if (!put.ok) throw new TypefullyError(`Typefully's file storage refused the image (HTTP ${put.status})`, put.status, 'upload_failed', true)

    const deadline = Date.now() + (this.options.mediaReadyTimeoutMs ?? 60_000)
    for (let wait = 500; ; wait = Math.min(wait * 2, 4_000)) {
      const media = await this.request('GET', `/media/${encodeURIComponent(mediaId)}`, undefined, { idempotent: true })
      if (media?.status === 'ready') return mediaId
      if (media?.status === 'failed') {
        const reason = typeof media.error_reason === 'string' ? `: ${media.error_reason.slice(0, 200)}` : ''
        throw new TypefullyError(`Typefully could not process the image${reason}`, null, 'media_failed', true)
      }
      if (Date.now() + wait > deadline) {
        throw new TypefullyError('Typefully is still processing the image; try again shortly', null, 'media_timeout', true)
      }
      await this.sleep(wait)
    }
  }

  /** Changes the alt text of uploaded media; it reaches a draft when the draft is next updated. */
  async updateMediaAltText(mediaId: string, altText: string): Promise<void> {
    await this.request('PATCH', `/media/${encodeURIComponent(mediaId)}`, { alt_text: altText || null }, { idempotent: true })
  }

  private async request(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body: unknown,
    { idempotent }: { idempotent: boolean },
  ): Promise<Record<string, unknown> | null> {
    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}/v2/social-sets/${this.options.socialSetId}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.options.apiKey}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (err) {
      // A timeout or dropped connection may happen after Typefully acted, so
      // repeating a create could make a duplicate. Updates and reads are safe.
      const reason = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'could not be completed'
      throw new TypefullyError(`Typefully request ${reason}`, null, 'network_error', idempotent)
    }

    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!response.ok) throw errorFromResponse(response.status, data, idempotent)
    return data
  }
}

function draftFrom(data: Record<string, unknown> | null): TypefullyDraft {
  if (!data || typeof data.id !== 'number') {
    throw new TypefullyError('Typefully returned an unexpected response', null, 'unexpected_response', false)
  }
  return {
    id: data.id,
    status: typeof data.status === 'string' ? data.status : null,
    privateUrl: typeof data.private_url === 'string' ? data.private_url : null,
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'Typefully cannot change this draft (it may already be published)',
  401: 'Typefully rejected the API key',
  402: 'The Typefully plan does not allow this request',
  403: 'The Typefully API key cannot write to this social set',
  404: 'Typefully could not find that social set, draft or image',
  409: 'The Typefully draft has comments that this update would remove',
  422: 'Typefully rejected the draft content',
  429: 'Typefully rate limit reached',
}

function errorFromResponse(status: number, data: Record<string, unknown> | null, idempotent: boolean): TypefullyError {
  const error = (data?.error ?? null) as { code?: unknown; message?: unknown } | null
  const code = typeof error?.code === 'string' ? error.code : `http_${status}`
  const detail = typeof error?.message === 'string' ? `: ${error.message.slice(0, 300)}` : ''
  const base = STATUS_MESSAGES[status] ?? (status >= 500 ? 'Typefully is unavailable' : `Typefully returned HTTP ${status}`)
  // 4xx responses mean nothing was created. A 5xx may or may not have saved a
  // new draft, so only idempotent requests are marked safe to retry then.
  return new TypefullyError(`${base}${detail}`, status, code, (status >= 400 && status < 500) || idempotent)
}
