-- Content-generation bookkeeping on drafts.
--
-- Queue messages can be delivered more than once (retries, redelivery after a
-- worker restart), so each generation job claims a row by a stable key before
-- it calls a model. A second delivery finds the claim and does nothing, which
-- avoids duplicate drafts and duplicate AI spend.

ALTER TABLE drafts
  ADD COLUMN generation_key        TEXT,
  ADD COLUMN generation_status     TEXT NOT NULL DEFAULT 'generated'
                                   CHECK (generation_status IN ('generating', 'generated', 'failed')),
  ADD COLUMN generation_started_at TIMESTAMPTZ,
  ADD COLUMN generation_error      TEXT,
  -- Problems found when checking the model output, such as an X post over the
  -- character limit. They are shown to the reviewer; text is never cut silently.
  ADD COLUMN warnings              JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- References held by external services, keyed by provider, for example
  -- {"typefully": {"status": "synced", "draft_id": 123, "private_url": "..."}}.
  ADD COLUMN provider_refs         JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD CONSTRAINT drafts_generation_key_unique UNIQUE (workspace_id, generation_key);

-- The material status endpoint lists a material's drafts.
CREATE INDEX drafts_material_idx ON drafts (workspace_id, material_id);
