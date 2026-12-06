import { queueOrderUpdate } from '@/lib/notifications/whatsapp-milestones';
import { flushOrderUpdates } from '@/lib/notifications/checkout-receipt';
// Admin single order endpoint - GET detail, PATCH status
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession, requireRole } from '@/lib/auth';
import { shiprocketConfigured } from '@/lib/shiprocket';
import { sendEmail, orderShippedEmail, orderDeliveredEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VALID_STATUSES = ['PLACED','CONFIRMED','PACKED','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'];

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();
  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    // Allow lookup by orderNumber OR id
    const order = await prisma.order.findFirst({
      where: { OR: [{ orderNumber: params.id }, { id: params.id }] },
      include: {
        user: { select: { id: true, email: true, name: true, phone: true } },
        address: true,
        items: {
          include: {
            product: { select: { id: true, name: true, slug: true, sku: true, images: true } },
            variant: { select: { id: true, size: true, color: true } },
          },
        },
      },
    });
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    const [receipts,legacy,whatsappUpdates]=await Promise.all([
      prisma.notificationDispatch.findMany({where:{orderId:order.id,templateName:'checkout_receipt'},orderBy:{createdAt:'asc'},select:{channel:true,status:true,recipient:true,errorMessage:true}}),
      prisma.notificationLog.findMany({where:{contextId:order.id,contextType:'ORDER',event:{in:['ORDER_CONFIRMED','ORDER_PLACED']}},orderBy:{createdAt:'desc'},take:12,select:{channel:true,status:true,recipient:true,errorMessage:true}}),
      prisma.notificationDispatch.findMany({where:{orderId:order.id,channel:'WHATSAPP',templateName:{startsWith:'order_update_'}},orderBy:{createdAt:'asc'},select:{event:true,status:true,errorMessage:true}}),
    ]);
    const byChannel = new Map(receipts.map(receipt => [receipt.channel, receipt]));
    for (const previous of legacy) {
      if (!byChannel.has(previous.channel)) byChannel.set(previous.channel, previous);
    }
    const confirmations = [...byChannel.values()].map(r => ({ ...r, status: r.status.toLowerCase() }));
    return NextResponse.json({ order:{...order,confirmations,whatsappUpdates}, shiprocketConfigured: shiprocketConfigured() });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getSession();
  if (!requireRole(user, ['ADMIN', 'SUPER_ADMIN'])) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const { status: requestedStatus, trackingUrl, awbNumber, courier } = body;
    if (requestedStatus && !VALID_STATUSES.includes(requestedStatus)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }
    const existing = await prisma.order.findFirst({
      where: { OR: [{ orderNumber: params.id }, { id: params.id }] },
      select: { id: true, status: true },
    });
    if (!existing) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const status = requestedStatus !== existing.status ? requestedStatus : undefined;
    const data: any = {};
    if (status) {
      data.status = status;
      if (status === 'SHIPPED') data.shippedAt = new Date();
      if (status === 'DELIVERED') data.deliveredAt = new Date();
    }
    if (trackingUrl !== undefined) data.trackingUrl = trackingUrl;
    if (awbNumber !== undefined) data.awbNumber = awbNumber;
    if (courier !== undefined) data.courier = courier;

    const updated = await prisma.$transaction(async tx => {
      if (Object.keys(data).length) {
        const changed = await tx.order.updateMany({where: {id: existing.id, status: existing.status}, data});
        if (!changed.count) return null;
        if (status==='PACKED' || status==='SHIPPED') await queueOrderUpdate(tx,existing.id,status==='PACKED'?'packed':'shipped');
      }
      return tx.order.findUnique({where: {id: existing.id}, include: {user: true,address:{select:{name:true}}}});
    });
    if (!updated) return NextResponse.json({ error: 'Order changed. Refresh before saving.' }, { status: 409 });

    if (status==='PACKED' || status==='SHIPPED') await flushOrderUpdates(updated.id);
    // v23.40.9 — Auto-post to revenue ledger on CONFIRMED or DELIVERED.
    // Idempotent (SalesInvoice.orderId unique). COD orders typically become
    // PAID when delivered, so DELIVERED is the more reliable hook for COD.
    if (status === 'CONFIRMED' || status === 'DELIVERED') {
      try {
        const { postOrderToInvoice } = await import('@/lib/finance/post-order');
        await postOrderToInvoice(updated.id, user!.id);
      } catch (e: any) {
        console.warn('[order PATCH] revenue posting failed:', e?.message);
      }
    }

    // v23.40.12 — Auto-reverse revenue ledger on REFUNDED / CANCELLED.
    // Posts negative mirror RevenueEntries + negative SalesInvoicePayment so
    // the customer ledger reflects the refund. Idempotent on invoice.paymentStatus.
    if (status === 'REFUNDED' || status === 'CANCELLED') {
      try {
        const { reverseOrderRevenue } = await import('@/lib/finance/reverse-order');
        // Pull the invoice total so we can refund the full amount
        const inv = await prisma.salesInvoice.findUnique({
          where: { orderId: updated.id },
          select: { totalPaise: true, paidPaise: true },
        });
        if (inv && inv.paidPaise > 0) {
          await reverseOrderRevenue({
            orderId: updated.id,
            refundAmountPaise: inv.paidPaise,        // refund what was actually collected
            proportionReversed: 1,                    // full reversal
            reason: status,                            // 'REFUNDED' or 'CANCELLED'
            postedByUserId: user!.id,
          });
        }
      } catch (e: any) {
        console.warn('[order PATCH] revenue reversal failed:', e?.message);
      }
    }

    // Auto-create GST e-invoice row on CONFIRMED (B2B only). Idempotent via
    // unique orderId. B2C is marked EXEMPT so the finance team can see it but
    // doesn't need to file an IRN.
    if (status === 'CONFIRMED') {
      try {
        const existingEi = await prisma.gstEInvoice.findUnique({
          where: { orderId: updated.id },
        });
        if (!existingEi) {
          await prisma.gstEInvoice.create({
            data: {
              orderId: updated.id,
              status: updated.gstinCustomer ? 'PENDING' : 'EXEMPT',
              payload: { autoQueued: true, queuedAt: new Date().toISOString() },
            },
          });
        }
      } catch (e: any) {
        console.warn('[order PATCH] gst e-invoice queue failed:', e?.message);
      }
    }

    // Unified notification on status change. Routes through the engine —
    // logs, respects user preferences, fans out across configured channels.
    if (status && !(status==='CONFIRMED' && await prisma.notificationDispatch.count({where:{orderId:updated.id,templateName:'checkout_receipt'}})) && ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REFUNDED', 'CONFIRMED'].includes(status)) {
      try {
        const { notify } = await import('@/lib/notifications');
        const eventMap: Record<string, any> = {
          SHIPPED:   'ORDER_SHIPPED',
          DELIVERED: 'ORDER_DELIVERED',
          OUT_FOR_DELIVERY: 'ORDER_OUT_FOR_DELIVERY',
          CANCELLED: 'ORDER_CANCELLED',
          REFUNDED:  'ORDER_REFUNDED',
          CONFIRMED: 'ORDER_CONFIRMED',
        };
        const recipientEmail = updated.checkoutEmail || updated.guestEmail || updated.user?.email;
        const recipients = updated.userId
          ? { userId: updated.userId, ...(recipientEmail ? {orderContact:{email:recipientEmail,name:updated.address?.name || updated.guestName || undefined}} : {}) }
          : recipientEmail ? { recipients: [{ email: recipientEmail, name:updated.address?.name || updated.guestName || undefined }] } : null;
        if (recipients) {
          // v23.37.2: include phone for SMS (defensive string cast)
          const rawPhone = (updated as any).guestPhone || (updated.user as any)?.phone;
          const phoneStr: string = rawPhone ? String(rawPhone) : '';
          if (!updated.userId && phoneStr && (recipients as any).recipients) {
            (recipients as any).recipients[0].phone = phoneStr;
          }
          // Build SMS vars matching each DLT template's varOrder
          const smsVarsByEvent: Record<string, Record<string, string>> = {
            ORDER_SHIPPED: {
              orderNumber: updated.orderNumber,
              courier: updated.courier || 'courier',
              tracking: updated.awbNumber || updated.trackingUrl || 'see email',
            },
            ORDER_DELIVERED: { orderNumber: updated.orderNumber },
            ORDER_CANCELLED: { orderNumber: updated.orderNumber },
            ORDER_CONFIRMED: { orderNumber: updated.orderNumber },
            ORDER_REFUNDED: {
              amount: Math.round((updated.total || 0) / 100).toString(),
              orderNumber: updated.orderNumber,
            },
          };
          await notify({
            event: eventMap[status],
            ...recipients,
            data: {
              orderNumber: updated.orderNumber,
              trackingNumber: updated.awbNumber,
              trackingUrl: updated.trackingUrl,
              courier: updated.courier,
              amountPaise: updated.total,
            },
            context: {
              type: 'ORDER',
              id: updated.id,
              smsVars: smsVarsByEvent[eventMap[status]] || {},
            } as any,
          }).catch(e => console.warn('[notify order]', e?.message));
        }
      } catch (e: any) {
        console.warn('[order PATCH] notify failed:', e?.message);
      }
    }

    return NextResponse.json({ success: true, order: updated });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
