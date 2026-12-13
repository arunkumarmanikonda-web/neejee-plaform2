import { cookies } from 'next/headers';
import { reviewCookie } from '@/lib/collection-review';
import { CollectionCheckout } from '@/components/checkout/CollectionCheckout';
import { AndroidWebsiteCheckout } from '@/components/checkout/AndroidWebsiteCheckout';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function CheckoutLayout({ children }: { children: React.ReactNode }) {
  const preview = (await cookies()).get(reviewCookie)?.value === '1';
  return <AndroidWebsiteCheckout>{preview ? <CollectionCheckout/> : children}</AndroidWebsiteCheckout>;
}
