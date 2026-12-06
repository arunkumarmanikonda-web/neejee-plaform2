-- Studio source namespaces are private even if an older admin client saves its cached form.
ALTER TABLE "Product" ADD CONSTRAINT "Product_no_raw_listing_photos" CHECK (
  concat_ws(' ', "cataloguePreferredImage", array_to_string(images,' ')) !~ '(/api/admin/raw-photos/|/storage/v1/(object|render/image)/(public|authenticated|sign)/[^/]+/(raw/)?(products/new|ai-photo-studio/raw)/)'
);
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_no_raw_listing_photos" CHECK (
  coalesce(array_to_string(images,' '),'') !~ '(/api/admin/raw-photos/|/storage/v1/(object|render/image)/(public|authenticated|sign)/[^/]+/(raw/)?(products/new|ai-photo-studio/raw)/)'
);
