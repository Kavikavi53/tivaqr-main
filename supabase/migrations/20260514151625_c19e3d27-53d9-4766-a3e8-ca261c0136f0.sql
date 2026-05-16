
create table public.pdf_files (
  id uuid not null default gen_random_uuid() primary key,
  file_name text not null,
  file_size bigint not null,
  storage_path text not null,
  created_at timestamp with time zone not null default now()
);

alter table public.pdf_files enable row level security;

create policy "Anyone can insert pdf_files"
  on public.pdf_files for insert
  with check (true);

create policy "Anyone can view pdf_files"
  on public.pdf_files for select
  using (true);

insert into storage.buckets (id, name, public)
values ('pdfs', 'pdfs', true);

create policy "Anyone can upload pdfs"
  on storage.objects for insert
  with check (bucket_id = 'pdfs');

create policy "Anyone can view pdfs"
  on storage.objects for select
  using (bucket_id = 'pdfs');
