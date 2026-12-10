// Shapes returned by the Motia API, as this app uses them.

export type Role = 'owner' | 'admin' | 'editor' | 'viewer'

export interface SessionUser {
  userId: string
  workspaceId: string
  email: string
  name: string
  role: Role
  timezone: string
}

export interface WorkflowRun {
  id?: string
  step_name: string
  flow_name?: string
  resource_type: string | null
  resource_id: string | null
  status: 'queued' | 'running' | 'completed' | 'failed'
  progress_pct: number
  message: string
  error_message: string | null
  created_at: string
}

export interface Readiness {
  ai: { mode: string; openai: boolean; ollamaConfigured: boolean }
  database: { configured: boolean }
  ingestion: { firecrawl: boolean }
  publishing: Record<string, boolean>
  storage: { configured: boolean; provider: string }
  tokenEncryption: boolean
}

export interface Overview {
  user: SessionUser
  counts: Record<string, number>
  recentMaterials: Array<{
    id: string
    source_type: string
    title: string
    status: MaterialStatus
    error_message: string | null
    created_at: string
  }>
  recentRuns: WorkflowRun[]
  readiness: Readiness
}

export type MaterialStatus = 'pending' | 'processing' | 'ready' | 'failed'

export interface Draft {
  id: string
  platform: 'linkedin' | 'x' | 'facebook' | 'instagram'
  title: string
  body: string
  thread: Array<{ text: string }>
  approval_status: 'draft' | 'awaiting_approval' | 'approved' | 'rejected' | 'archived'
  generation_status: 'generating' | 'generated' | 'failed'
  generation_error: string | null
  warnings: string[]
  provider: string | null
  model: string | null
  revision: number
  /** Images to post with the draft, in order. */
  media_asset_ids: string[]
  /** Set once an approved draft is sent to Typefully; revision is the approved revision it holds. */
  typefully: { status: string; private_url?: string | null; error?: string; safe_to_retry?: boolean; revision?: number } | null
  created_at: string
}

export interface MaterialProgress {
  material: {
    id: string
    campaign_id: string | null
    source_type: string
    title: string
    source_url: string | null
    status: MaterialStatus
    error_message: string | null
    text_length: number
    requested_platforms: string[] | null
    file_name: string | null
    page_count: number | null
    truncated: boolean | null
    captions_auto_generated: boolean | null
    created_at: string
    updated_at: string
  }
  drafts: Draft[]
  runs: WorkflowRun[]
}

export type CampaignStatus = 'draft' | 'active' | 'completed' | 'archived'
export type CampaignPlatform = 'linkedin' | 'x' | 'facebook' | 'instagram'

export interface Campaign {
  id: string
  title: string
  description: string
  category: string
  objectives: string[]
  target_platforms: CampaignPlatform[]
  status: CampaignStatus
  /** Calendar day, YYYY-MM-DD. */
  start_date: string | null
  end_date: string | null
  material_count: number
  draft_count: number
  awaiting_approval_count: number
  created_at: string
  updated_at: string
}

export interface CampaignList {
  campaigns: Campaign[]
  categories: string[]
}

export interface CampaignDetail {
  campaign: Campaign
  materials: Array<{
    id: string
    source_type: string
    title: string
    source_url: string | null
    status: MaterialStatus
    error_message: string | null
    created_at: string
  }>
  drafts: Array<{
    id: string
    material_id: string | null
    platform: Draft['platform']
    title: string
    preview: string
    approval_status: Draft['approval_status']
    generation_status: Draft['generation_status']
    updated_at: string
  }>
}

export interface MaterialList {
  materials: Array<{
    id: string
    source_type: string
    title: string
    source_url: string | null
    status: MaterialStatus
    error_message: string | null
    campaign_id: string | null
    campaign_title: string | null
    draft_count: number
    awaiting_approval_count: number
    created_at: string
  }>
  total: number
  page: number
  pageSize: number
}

export interface MediaAsset {
  id: string
  campaign_id: string | null
  file_name: string
  mime_type: string
  byte_size: number
  width: number | null
  height: number | null
  alt_text: string
  is_ai_generated: boolean
  sort_order: number
  status: 'active' | 'archived'
  created_at: string
}
