import { NextResponse } from 'next/server';
import { readStorefrontProduct } from '@/lib/catalog/read-storefront-product';
import {
  CATALOGUE_STOCK_VISIBILITY,
  PRODUCT_READ_MODEL_VERSION,
} from '@/lib/catalog/contracts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ROUTE_READ_MODEL_VERSION = 'phase1.public.product.v2';

export async function GET(_request: Request, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  try {
    const product = await readStorefrontProduct(params.slug);
    if (!product) return NextResponse.json({error:'Product not found'},{status:404});
    const now=new Date();
    const response = NextResponse.json({
      readModel: {
        version: ROUTE_READ_MODEL_VERSION,
        canonicalVersion: PRODUCT_READ_MODEL_VERSION,
        generatedAt: now.toISOString(),
        stockVisibility: CATALOGUE_STOCK_VISIBILITY,
      },
      product,
    });

    response.headers.set('x-read-model-version', ROUTE_READ_MODEL_VERSION);
    response.headers.set('x-canonical-read-model-version', PRODUCT_READ_MODEL_VERSION);
    response.headers.set(
      'x-supported-stock-visibility',
      CATALOGUE_STOCK_VISIBILITY.join(',')
    );

    return response;
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || 'Failed to load product' },
      { status: 500 }
    );
  }
}
