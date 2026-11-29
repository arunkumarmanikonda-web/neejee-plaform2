import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { accountDeletionPath, accountDeletionReference, deletionKeyPrefix } from '@/lib/account-deletion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Delete your account | Neejee' };

const signIn = '/login?next=' + encodeURIComponent(accountDeletionPath);
const privacyEmail = 'mailto:hello@neejee.com?subject=Request%20to%20delete%20my%20Neejee%20account';

async function submitDeletion(form: FormData) {
  'use server';
  const user = await getSession();
  if (!user) redirect(signIn);
  if (user.role !== 'CUSTOMER' || form.get('confirm') !== 'yes') redirect(accountDeletionPath);
  const id = accountDeletionReference(user.id);
  const pieceId = deletionKeyPrefix + user.id;
  try {
    await prisma.shopEnquiry.createMany({
      data: { id, pieceId, email: user.email, message: 'Customer requested deletion from their signed-in Neejee account.' },
      skipDuplicates: true,
    });
  } catch {
    redirect(accountDeletionPath + '?status=retry');
  }
  redirect(accountDeletionPath);
}

export default async function DeleteAccountPage({searchParams}: {searchParams: Promise<{status?: string}>}) {
  const user = await getSession();
  const isCustomer = user?.role === 'CUSTOMER';
  const query = await searchParams;
  const request = isCustomer ? await prisma.shopEnquiry.findFirst({
    where: { id: accountDeletionReference(user.id), pieceId: deletionKeyPrefix + user.id },
    select: { id: true, handledAt: true },
  }) : null;

  return <>
    <Header />
    <main className="max-w-2xl mx-auto px-6 py-16 space-y-6">
      <h1 className="font-display text-4xl text-kohl">Delete your Neejee account</h1>
      <p>You can request deletion of your customer account and its personal data, including saved addresses, preferences and wishlist. Oye Imagine Private Limited operates Neejee.</p>
      <p>Order, tax, accounting and dispute records may need to be kept for as long as the applicable obligation requires. See the <Link className="text-madder underline" href="/legal/privacy">privacy notice</Link> for retention details.</p>
      {request ? <div role="status" className="border border-mitti/30 p-5">
        <h2 className="font-display text-2xl">{request.handledAt ? 'Your request has been handled' : 'Your request is on file'}</h2>
        <p className="mt-2">Reference NJ-{request.id.slice(0,8).toUpperCase()}. {request.handledAt ? 'Contact us below if you have questions about the outcome.' : 'The Neejee team will verify ownership through your registered contact before completing the request.'}</p>
      </div> : isCustomer ? <form action={submitDeletion} className="space-y-4">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
          <span>I want Neejee to delete my customer account and associated personal data.</span>
        </label>
        {query.status === 'retry' && <p role="alert">Your request could not be confirmed. Please try again or contact us below.</p>}
        <button type="submit" className="btn-primary">Request account deletion</button>
      </form> : !user ? <Link className="btn-primary inline-flex" href={signIn}>Sign in to request deletion</Link> :
        <p>You are signed in to a business workspace. For a privacy request about this account, contact Neejee below.</p>}
      <p>Lost access or prefer to contact us directly? Email <a className="text-madder underline" href={privacyEmail}>hello@neejee.com</a> with your registered email or mobile number and ask to delete your account. We will verify ownership before acting.</p>
    </main>
    <Footer />
  </>;
}
