-- A question can show a picture. Files live in Supabase Storage, in a public bucket: links are random,
-- and students only see one once its question is open.

alter table public.questions
  add column image_path text check (length(image_path) <= 200),
  add column image_alt  text check (length(image_alt) <= 200);   -- read out by screen readers

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-images', 'question-images', true, 5242880, array['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

-- Hosts upload into a folder named after their own account; students can't upload at all.
create policy "hosts upload question images" on storage.objects for insert to authenticated
  with check (bucket_id = 'question-images' and public.is_host() and (storage.foldername(name))[1] = auth.uid()::text);
