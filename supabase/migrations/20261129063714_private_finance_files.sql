insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('neejee-private-finance', 'neejee-private-finance', false, 20971520,
  array['image/jpeg','image/png','image/webp','image/gif','image/avif','application/pdf',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel',
        'text/csv','application/csv','text/plain',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword'])
on conflict (id) do nothing;
