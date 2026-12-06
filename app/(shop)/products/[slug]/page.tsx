import { notFound } from 'next/navigation';
import { readStorefrontProduct } from '@/lib/catalog/read-storefront-product';
import ProductDetailClient from './ProductDetailClient';

export const dynamic='force-dynamic';
export default async function ProductPage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  const product=await readStorefrontProduct(slug);
  if (!product) notFound();
  return <ProductDetailClient product={product}/>;
}
