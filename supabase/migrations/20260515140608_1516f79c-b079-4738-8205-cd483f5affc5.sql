-- 1. Make the pdfs bucket private
UPDATE storage.buckets SET public = false WHERE id = 'pdfs';

-- 2. Drop any permissive public SELECT policies on storage.objects for the pdfs bucket
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

-- 3. Tighten the INSERT policy on pdf_files
DROP POLICY IF EXISTS "Anyone can insert pdf_files" ON public.pdf_files;

CREATE POLICY "Public can register pdf_files with limits"
ON public.pdf_files
FOR INSERT
TO public
WITH CHECK (
  file_size > 0
  AND file_size <= 52428800 -- 50 MB
  AND length(file_name) BETWEEN 1 AND 500
  AND length(storage_path) BETWEEN 1 AND 500
  AND (
    slug IS NULL
    OR (
      length(slug) BETWEEN 3 AND 32
      AND slug ~ '^[a-z0-9][a-z0-9-]{2,31}$'
      AND slug NOT IN ('admin','api','app','auth','file','files','s','static','assets','public','login','signup','settings','dashboard','tivaqr','tiva','qr','help','about','contact','privacy','terms')
    )
  )
);
