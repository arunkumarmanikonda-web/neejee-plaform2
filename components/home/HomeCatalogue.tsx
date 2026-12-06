'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { ProductCard } from '@/components/product/ProductCard';
import type { HomeCataloguePage } from '@/lib/home-catalogue';

export function HomeCatalogue({initial}: {initial:HomeCataloguePage|null}) {
  const [pages, setPages] = useState<HomeCataloguePage[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const next = (pages.at(-1) ?? initial)?.next;
  const products = [...(initial?.products ?? []), ...pages.flatMap(page => page.products)];
  async function more() {
    if (!next || busy.current) return;
    busy.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch('/api/shop/catalogue?'+new URLSearchParams(next));
      if (!response.ok) throw new Error('Catalogue request failed');
      const page:HomeCataloguePage = await response.json();
      setPages(previous => [...previous,page]);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  return <section id="full-catalogue" aria-labelledby="catalogue-heading" className={(products.length===2 ? "max-w-5xl" : "max-w-8xl")+" mx-auto scroll-mt-40 px-6 lg:px-12 py-16"}>
    <h2 id="catalogue-heading" className="font-display text-4xl lg:text-5xl text-kohl mb-8">Full catalogue</h2>
    {products.length>0 ? <div className={"grid gap-5 lg:gap-8 "+(products.length<=2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 md:grid-cols-3 lg:grid-cols-4")}>
      {products.map(product => <ProductCard key={product.id} product={product}/>)}
    </div> : initial ? <p>New pieces are on their way.</p> : <Link className="underline" href="/products">View the catalogue</Link>}
    {next && <div className="mt-8">
      <button type="button" onClick={more} disabled={loading} className="min-h-11 border border-mitti/50 px-5 py-2">
        {loading ? 'Loading pieces…' : 'Show more pieces'}
      </button>
      {failed && <p role="status" className="mt-2">Couldn’t load more pieces. Please try again.</p>}
    </div>}
  </section>;
}
