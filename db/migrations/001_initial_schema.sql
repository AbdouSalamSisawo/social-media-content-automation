-- ============================================================================
-- Migration 001: initial multi-tenant schema (PostgreSQL 15+)
--
-- Tenant isolation is enforced by the database, not only by application code:
-- every domain table carries workspace_id, and references between domain rows
-- use composite foreign keys (workspace_id, <ref>_id), so a row can never point
-- at a row that belongs to another workspace.
--
-- ON DELETE SET NULL (column) (PostgreSQL 15+) clears only the reference
-- column, never workspace_id.
-- ============================================================================

CREATE TABLE users (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL,
  name            TEXT NOT NULL,
  password_hash   TEXT NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE workspaces (
  id                         TEXT PRIMARY KEY,
  name                       TEXT NOT NULL,
  slug                       TEXT NOT NULL UNIQUE,
  owner_user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  timezone                   TEXT NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  -- Autopilot is off until the owner explicitly enables and configures it.
  autopilot_enabled          BOOLEAN NOT NULL DEFAULT FALSE,
  autopilot_emergency_pause  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE workspace_members (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX workspace_members_user_idx ON workspace_members (user_id);

CREATE TABLE sessions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  -- Only a SHA-256 hash of the session token is stored.
  token_hash    TEXT NOT NULL UNIQUE,
  expires_at    TIMESTAMPTZ NOT NULL,
  revoked_at    TIMESTAMPTZ,
  ip_address    TEXT,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE password_reset_tokens (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Audit rows deliberately have no foreign keys, so they survive deletion of
-- the users and workspaces they describe.
CREATE TABLE audit_logs (
  id             TEXT PRIMARY KEY,
  workspace_id   TEXT,
  user_id        TEXT,
  action         TEXT NOT NULL,
  resource_type  TEXT NOT NULL,
  resource_id    TEXT,
  details        JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_workspace_created_idx ON audit_logs (workspace_id, created_at DESC);

CREATE TABLE campaigns (
  id                TEXT PRIMARY KEY,
  workspace_id      TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title             TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  category          TEXT NOT NULL DEFAULT 'general',
  objectives        JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_platforms  JSONB NOT NULL DEFAULT '[]'::jsonb,
  status            TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'active', 'completed', 'archived')),
  start_date        DATE,
  end_date          DATE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX campaigns_workspace_status_idx ON campaigns (workspace_id, status, updated_at DESC);

CREATE TABLE materials (
  id              TEXT PRIMARY KEY,
  workspace_id    TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id     TEXT,
  source_type     TEXT NOT NULL
                  CHECK (source_type IN ('url', 'text', 'pdf', 'youtube', 'image', 'video')),
  title           TEXT NOT NULL DEFAULT '',
  source_url      TEXT,
  raw_text        TEXT,
  extracted_text  TEXT,
  summary         TEXT,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, campaign_id)
    REFERENCES campaigns (workspace_id, id) ON DELETE SET NULL (campaign_id)
);
CREATE INDEX materials_workspace_campaign_idx ON materials (workspace_id, campaign_id);
CREATE INDEX materials_workspace_status_idx ON materials (workspace_id, status);

CREATE TABLE media_assets (
  id                TEXT PRIMARY KEY,
  workspace_id      TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id       TEXT,
  material_id       TEXT,
  -- Derivatives (crops, exports, clips) point at the asset they came from.
  -- Originals are never modified in place.
  parent_asset_id   TEXT,
  kind              TEXT NOT NULL CHECK (kind IN ('image', 'video', 'audio', 'document', 'other')),
  is_original       BOOLEAN NOT NULL DEFAULT TRUE,
  is_ai_generated   BOOLEAN NOT NULL DEFAULT FALSE,
  file_name         TEXT NOT NULL,
  mime_type         TEXT NOT NULL,
  byte_size         BIGINT NOT NULL CHECK (byte_size >= 0),
  width             INTEGER,
  height            INTEGER,
  duration_seconds  DOUBLE PRECISION,
  storage_provider  TEXT NOT NULL,
  storage_key       TEXT NOT NULL UNIQUE,
  sha256            TEXT NOT NULL,
  alt_text          TEXT NOT NULL DEFAULT '',
  vision_context    JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'deleted')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CHECK (NOT (is_original AND is_ai_generated)),
  FOREIGN KEY (workspace_id, campaign_id)
    REFERENCES campaigns (workspace_id, id) ON DELETE SET NULL (campaign_id),
  FOREIGN KEY (workspace_id, material_id)
    REFERENCES materials (workspace_id, id) ON DELETE SET NULL (material_id),
  FOREIGN KEY (workspace_id, parent_asset_id)
    REFERENCES media_assets (workspace_id, id) ON DELETE SET NULL (parent_asset_id)
);
CREATE INDEX media_assets_workspace_status_idx ON media_assets (workspace_id, status, sort_order);
CREATE INDEX media_assets_workspace_campaign_idx ON media_assets (workspace_id, campaign_id);

CREATE TABLE brand_voices (
  id                   TEXT PRIMARY KEY,
  workspace_id         TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name                 TEXT NOT NULL,
  tone                 TEXT NOT NULL DEFAULT '',
  formality            TEXT NOT NULL DEFAULT '',
  vocabulary           JSONB NOT NULL DEFAULT '[]'::jsonb,
  style_notes          TEXT NOT NULL DEFAULT '',
  avoid_words          JSONB NOT NULL DEFAULT '[]'::jsonb,
  platform_overrides   JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Only posts the user explicitly approves as style examples go here.
  approved_examples    JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE social_accounts (
  id                       TEXT PRIMARY KEY,
  workspace_id             TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  platform                 TEXT NOT NULL CHECK (platform IN ('linkedin', 'x', 'facebook', 'instagram')),
  account_name             TEXT NOT NULL,
  external_account_id      TEXT NOT NULL,
  account_type             TEXT NOT NULL DEFAULT 'personal',
  status                   TEXT NOT NULL DEFAULT 'active'
                           CHECK (status IN ('active', 'expired', 'revoked', 'error', 'disconnected')),
  -- AES-256-GCM ciphertext (services/ts/crypto/tokens.ts); never plaintext.
  encrypted_access_token   TEXT,
  encrypted_refresh_token  TEXT,
  token_expires_at         TIMESTAMPTZ,
  scopes                   JSONB NOT NULL DEFAULT '[]'::jsonb,
  capabilities             JSONB NOT NULL DEFAULT '{}'::jsonb,
  preferences              JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, platform, external_account_id)
);

CREATE TABLE drafts (
  id               TEXT PRIMARY KEY,
  workspace_id     TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  campaign_id      TEXT,
  material_id      TEXT,
  platform         TEXT NOT NULL CHECK (platform IN ('linkedin', 'x', 'facebook', 'instagram')),
  title            TEXT NOT NULL DEFAULT '',
  body             TEXT NOT NULL DEFAULT '',
  thread           JSONB NOT NULL DEFAULT '[]'::jsonb,
  media_asset_ids  JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Factual claims with their grounding source (material, user, or unverified).
  claims           JSONB NOT NULL DEFAULT '[]'::jsonb,
  language         TEXT NOT NULL DEFAULT 'en',
  provider         TEXT,
  model            TEXT,
  approval_status  TEXT NOT NULL DEFAULT 'draft'
                   CHECK (approval_status IN ('draft', 'awaiting_approval', 'approved', 'rejected', 'archived')),
  revision         INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, campaign_id)
    REFERENCES campaigns (workspace_id, id) ON DELETE SET NULL (campaign_id),
  FOREIGN KEY (workspace_id, material_id)
    REFERENCES materials (workspace_id, id) ON DELETE SET NULL (material_id)
);
CREATE INDEX drafts_workspace_status_idx ON drafts (workspace_id, approval_status, updated_at DESC);

CREATE TABLE scheduled_posts (
  id                  TEXT PRIMARY KEY,
  workspace_id        TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  draft_id            TEXT NOT NULL,
  social_account_id   TEXT,
  provider            TEXT NOT NULL CHECK (provider IN ('typefully', 'native', 'manual')),
  scheduled_for       TIMESTAMPTZ NOT NULL,
  timezone            TEXT NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  status              TEXT NOT NULL DEFAULT 'scheduled'
                      CHECK (status IN ('scheduled', 'publishing', 'published', 'failed',
                                        'cancelled', 'manual_action_required')),
  -- One key per (draft, destination). Retries reuse it, so a post can never be
  -- published twice even when several providers are configured.
  idempotency_key     TEXT NOT NULL UNIQUE,
  external_post_id    TEXT,
  external_url        TEXT,
  error_message       TEXT,
  retry_count         INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  next_attempt_at     TIMESTAMPTZ,
  locked_at           TIMESTAMPTZ,
  published_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, draft_id)
    REFERENCES drafts (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, social_account_id)
    REFERENCES social_accounts (workspace_id, id) ON DELETE SET NULL (social_account_id),
  CHECK (status <> 'published' OR published_at IS NOT NULL)
);
-- The dispatcher claims due rows with FOR UPDATE SKIP LOCKED using this index.
CREATE INDEX scheduled_posts_due_idx ON scheduled_posts (status, scheduled_for);

CREATE TABLE ai_usage_logs (
  id                  TEXT PRIMARY KEY,
  workspace_id        TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id             TEXT REFERENCES users(id) ON DELETE SET NULL,
  campaign_id         TEXT,
  task_type           TEXT NOT NULL,
  provider            TEXT NOT NULL,
  model               TEXT NOT NULL,
  prompt_tokens       INTEGER NOT NULL DEFAULT 0,
  completion_tokens   INTEGER NOT NULL DEFAULT 0,
  total_tokens        INTEGER NOT NULL DEFAULT 0,
  -- Never present an estimate as a charge: cost_source says which this is.
  cost_usd            NUMERIC(12, 6),
  cost_source         TEXT NOT NULL DEFAULT 'estimated'
                      CHECK (cost_source IN ('provider_reported', 'estimated', 'local_no_cost', 'unknown')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, campaign_id)
    REFERENCES campaigns (workspace_id, id) ON DELETE SET NULL (campaign_id)
);
CREATE INDEX ai_usage_logs_workspace_created_idx ON ai_usage_logs (workspace_id, created_at DESC);

CREATE TABLE workflow_runs (
  id              TEXT PRIMARY KEY,
  workspace_id    TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  trace_id        TEXT NOT NULL,
  flow_name       TEXT NOT NULL,
  step_name       TEXT NOT NULL,
  resource_type   TEXT,
  resource_id     TEXT,
  status          TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  progress_pct    INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  message         TEXT NOT NULL DEFAULT '',
  error_message   TEXT,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX workflow_runs_workspace_created_idx ON workflow_runs (workspace_id, created_at DESC);
CREATE INDEX workflow_runs_resource_idx ON workflow_runs (resource_type, resource_id);
