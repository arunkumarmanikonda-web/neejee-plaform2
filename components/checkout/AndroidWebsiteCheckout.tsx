'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { androidContext } from '@/lib/android-storefront';

export function AndroidWebsiteCheckout({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'loading' | 'website' | 'handoff'>('loading');
  useEffect(() => {
    setMode(androidContext() === 'storefront' ? 'handoff' : 'website');
  }, []);

  if (mode === 'loading') return <main className="p-6" aria-busy="true">Opening checkout…</main>;
  if (mode === 'website') return <>{children}</>;

  // A real user tap allows Chrome to deliver the Android intent. Keep the
  // current route and order reference; WebsiteCheckout opens the same profile.
  const { pathname, search } = window.location;
  const destination = `intent://www.neejee.com${pathname}${search}#Intent;scheme=neejee-checkout;package=com.neejee.mobile;end`;
  return (
    <main className="mx-auto max-w-md px-6 py-12">
      <h1 className="font-display text-3xl">Continue to checkout</h1>
      <p className="my-4">Your bag is ready. Complete your order on neejee.com.</p>
      <a href={destination} className="btn-primary block text-center">Check out on neejee.com</a>
      <Link href="/cart" className="mt-5 block text-center underline">Return to your bag</Link>
    </main>
  );
}
