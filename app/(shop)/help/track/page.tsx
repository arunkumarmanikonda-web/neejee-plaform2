import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import TrackOrderLookup from './TrackOrderLookup';

export const dynamic = 'force-dynamic';

export default async function TrackOrderPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order } = await searchParams;
  const number = typeof order === 'string' ? order.trim().toUpperCase().slice(0, 80) : '';
  const session = await getSession();
  if (session && number) {
    const owned = await prisma.order.findFirst({
      where: { orderNumber: number, userId: session.id },
      select: { orderNumber: true },
    });
    if (owned) redirect('/orders/' + encodeURIComponent(owned.orderNumber));
  }
  return <TrackOrderLookup initialNumber={number} signedIn={Boolean(session)} />;
}
