-- Add smart-link columns
ALTER TABLE public.pdf_files
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_salt TEXT,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS max_scans INTEGER,
  ADD COLUMN IF NOT EXISTS scan_count INTEGER NOT NULL DEFAULT 0;

-- Slug constraints
CREATE UNIQUE INDEX IF NOT EXISTS pdf_files_slug_key ON public.pdf_files (lower(slug)) WHERE slug IS NOT NULL;

ALTER TABLE public.pdf_files
  DROP CONSTRAINT IF EXISTS pdf_files_slug_format_check;
ALTER TABLE public.pdf_files
  ADD CONSTRAINT pdf_files_slug_format_check
  CHECK (slug IS NULL OR slug ~ '^[a-z0-9][a-z0-9-]{2,31}$');

-- Tighten RLS: revoke broad public SELECT (data is now read via server fn / admin client)
DROP POLICY IF EXISTS "Anyone can view pdf_files" ON public.pdf_files;

-- Keep public insert (no login app)
-- Existing "Anyone can insert pdf_files" policy stays.