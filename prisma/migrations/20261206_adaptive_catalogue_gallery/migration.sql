ALTER TABLE public."AiPhotoJob" ADD COLUMN IF NOT EXISTS "gallerySpec" JSONB, ADD COLUMN IF NOT EXISTS "galleryReview" JSONB;
CREATE TABLE IF NOT EXISTS public."CatalogueGalleryShot" (
  "id" TEXT PRIMARY KEY,
  "jobId" TEXT NOT NULL REFERENCES public."AiPhotoJob"("id") ON DELETE CASCADE,
  "position" INTEGER NOT NULL,
  "recipe" JSONB NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'NEW',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "requestId" TEXT, "statusUrl" TEXT, "responseUrl" TEXT, "error" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("jobId", "position")
);
ALTER TABLE public."CatalogueGalleryShot" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."CatalogueGalleryShot" FROM anon, authenticated, PUBLIC;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "semHeadline" TEXT, ADD COLUMN IF NOT EXISTS "semDescription" TEXT, ADD COLUMN IF NOT EXISTS "semKeywords" TEXT;
