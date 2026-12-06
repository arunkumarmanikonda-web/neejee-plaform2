// v23.40.26.0 — Category redirect lookup
// GET /api/categories/redirect?slug=jewellery → { toSlug: 'accessories/jewellery', permanent: true }
import { NextResponse } from 'next/server';
import { findCategoryRedirect } from '@/lib/catalog/category-redirect';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = (url.searchParams.get('slug') || '').trim().toLowerCase();
  if (!slug) return NextResponse.json({ found: false });
  const redirect=await findCategoryRedirect(slug);
  if (!redirect) return NextResponse.json({found:false});
  return NextResponse.json({ found: true, ...redirect });
}
