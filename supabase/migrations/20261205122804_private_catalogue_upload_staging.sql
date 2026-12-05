insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('neejee-private-catalogue-uploads', 'neejee-private-catalogue-uploads', false, 15728640,
  array['image/jpeg','image/png','image/webp','image/gif','image/avif'])
on conflict (id) do nothing;
