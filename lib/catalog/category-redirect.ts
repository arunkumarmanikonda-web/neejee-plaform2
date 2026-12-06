import { prisma } from '@/lib/prisma';

export async function findCategoryRedirect(slug:string) {
  slug=slug.trim().toLowerCase();
  const redirect = await prisma.categoryRedirect.findUnique({
    where: { fromSlug: slug },
    select: { toSlug: true, permanent: true },
  });
  if (!redirect) return null;
  // Fire-and-forget hit counter
  prisma.categoryRedirect.update({
    where: { fromSlug: slug },
    data: { hitCount: { increment: 1 }, lastHitAt: new Date() },
  }).catch(() => {});
  return redirect;
}
