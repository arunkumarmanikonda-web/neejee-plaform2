// Admin variants for a product — POST creates a new variant
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validStockQuantity } from '@/lib/catalog/variant-stock';
import { getSession, requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();
  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN', 'CONTENT_EDITOR'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const product = await prisma.product.findFirst({
      where: { OR: [{ id: params.id }, { slug: params.id }, { sku: params.id }] },
      select: { id: true },
    });
    if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    if (!body.sku) return NextResponse.json({ error: 'SKU is required' }, { status: 400 });

    if (!validStockQuantity(body.inventory ?? 0) || !validStockQuantity(body.lowStockThreshold ?? 3)) {
      return NextResponse.json({error:'Stock and its alert threshold must be whole numbers of zero or more.'},{status:400});
    }
    const variant = await prisma.variant.create({
      data: {
        productId: product.id,
        sku: body.sku,
        size: body.size || null,
        color: body.color || null,
        colorHex: body.colorHex || null,
        material: body.material || null,
        inventory: parseInt(body.inventory ?? 0),
        lowStockThreshold: parseInt(body.lowStockThreshold ?? 3),
        mrp: body.mrp ? parseInt(body.mrp) : null,
        sellingPrice: body.sellingPrice ? parseInt(body.sellingPrice) : null,
        images: Array.isArray(body.images) ? body.images : [],
      },
    });
    return NextResponse.json({ success: true, variant });
  } catch (e: any) {
    if (e.code === 'P2002') return NextResponse.json({error:'Variant SKU already exists.'},{status:409});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
