CREATE POLICY "Anyone can upload to pdfs bucket"
ON storage.objects
FOR INSERT
TO public
WITH CHECK (bucket_id = 'pdfs');
