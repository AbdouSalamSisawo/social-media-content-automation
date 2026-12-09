// Typefully API v2 client: creates unscheduled drafts only.
//
// POST /v2/social-sets/{social_set_id}/drafts with a per-platform `platforms`
// object. Leaving out publish_at saves a draft that Typefully will not post;
// scheduling and publishing go through the approval flow, not this client.
// Typefully supports X and LinkedIn here; Facebook and Instagram use native
// connectors.

export const TYPEFULLY_BASE_URL = 'https://api.typefully.com'
const MAX_POSTS_PER_PLATFORM = 50

export type TypefullyPlatform = 'x' | 'linkedin'

export interface TypefullyDraftInput {
  platform: TypefullyPlatform
  /** One entry per post: a single LinkedIn post, or each post of an X thread. */
  posts: string[]
  title?: string
  tags?: string[]
}

export interface TypefullyDraft {
  id: number
  status: string | null
  privateUrl: string | null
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

  const payload: Record<string, unknown> = {
    platforms: { [input.platform]: { enabled: true, posts: posts.map((text) => ({ text })) } },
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
}

export class TypefullyClient {
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(private readonly options: ClientOptions) {
    if (!options.apiKey) throw new Error('Typefully API key is required')
    if (!/^\d+$/.test(options.socialSetId)) throw new Error('TYPEFULLY_SOCIAL_SET_ID must be a numeric social set id')
    this.baseUrl = (options.baseUrl ?? TYPEFULLY_BASE_URL).replace(/\/+$/, '')
    this.timeoutMs = options.timeoutMs ?? 15_000
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async createDraft(input: TypefullyDraftInput): Promise<TypefullyDraft> {
    const body = JSON.stringify(buildDraftPayload(input))
    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}/v2/social-sets/${this.options.socialSetId}/drafts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.options.apiKey}`, 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (err) {
      // A timeout or dropped connection may happen after Typefully saved the
      // draft, so sending it again could create a duplicate.
      const reason = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'could not be completed'
      throw new TypefullyError(`Typefully request ${reason}`, null, 'network_error', false)
    }

    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!response.ok) throw errorFromResponse(response.status, data)

    if (!data || typeof data.id !== 'number') {
      throw new TypefullyError('Typefully returned an unexpected response', response.status, 'unexpected_response', false)
    }
    return {
      id: data.id,
      status: typeof data.status === 'string' ? data.status : null,
      privateUrl: typeof data.private_url === 'string' ? data.private_url : null,
    }
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  401: 'Typefully rejected the API key',
  402: 'The Typefully plan does not allow this request',
  403: 'The Typefully API key cannot write to this social set',
  404: 'The Typefully social set was not found',
  422: 'Typefully rejected the draft content',
  429: 'Typefully rate limit reached',
}

function errorFromResponse(status: number, data: Record<string, unknown> | null): TypefullyError {
  const error = (data?.error ?? null) as { code?: unknown; message?: unknown } | null
  const code = typeof error?.code === 'string' ? error.code : `http_${status}`
  const detail = typeof error?.message === 'string' ? `: ${error.message.slice(0, 300)}` : ''
  const base = STATUS_MESSAGES[status] ?? (status >= 500 ? 'Typefully is unavailable' : `Typefully returned HTTP ${status}`)
  // 4xx responses mean the draft was not created. A 5xx may or may not have
  // saved it, so it is not marked safe to retry.
  return new TypefullyError(`${base}${detail}`, status, code, status >= 400 && status < 500)
}
