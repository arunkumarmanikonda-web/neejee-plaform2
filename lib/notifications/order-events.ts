import { milestonesLive } from './whatsapp-milestones';
import { orderWhatsAppEnabled, orderWhatsAppPhone } from './order-whatsapp';
import { storeOrigin } from '@/lib/store-origin';
// lib/notifications/order-events.ts
// v26.3b — Central dispatcher for order lifecycle SMS + WhatsApp.
//
// Called from:
//   - /api/checkout (COD order placed)
//   - /api/razorpay/verify (prepaid order confirmed)
//   - /api/admin/orders/[id] (status changes by admin)
//   - /api/webhooks/shiprocket (auto status flips)
//
// Email is NOT handled here — existing lib/email.ts pipelines handle the
// branded HTML emails. This module strictly fires the SMS and WA channels.

import { prisma } from '@/lib/prisma';
import { dispatchSms, dispatchWhatsApp } from './dispatcher';
import type { NotificationEvent } from './types';

function firstName(name: string | null | undefined): string {
  if (!name) return 'friend';
  return name.split(' ')[0] || 'friend';
}

function rupees(paise: number | null | undefined): string {
  if (!paise) return '0';
  return Math.round(paise / 100).toLocaleString('en-IN');
}

/**
 * Fire the right notifications for a single order event.
 * Reads the Order + items + user/guest to assemble template variables.
 * Skips silently if recipient missing for a channel.
 */
export async function fireOrderEvent(opts: {
  orderId: string;
  event: NotificationEvent;
  whatsappForUser?: string;
  extra?: Record<string, string>;  // e.g. { awbNumber: '...', courier: 'Delhivery' }
}) {
  const order = await prisma.order.findUnique({
    where: { id: opts.orderId },
    include: {
      user: { select: { id: true, name: true, phone: true, whatsappOptIn: true, notificationPref: { select: { whatsappOptIn: true } } } },
      address: { select: { phone: true, name: true } },
      items: {
        include: {
          product: { select: { name: true, craft: true, region: true } },
        },
      },
    },
  });
  if (!order) return { ok: false, error: 'Order not found' };

  // Resolve recipient + name
  const phone =
    (order.user as any)?.phone ||
    (order.address as any)?.phone ||
    null;
  const customerName =
    order.user?.name ||
    order.guestName ||
    (order.address as any)?.name ||
    null;
  const userId = order.userId;
  const recipient = orderWhatsAppPhone(order.user);
  async function whatsapp(event: NotificationEvent, variables: Record<string,string>) {
    if (milestonesLive() && ['ORDER_SHIPPED','ORDER_CONFIRMED','ORDER_PLACED'].includes(event)) {
      return {ok:false, skipped:'Handled by the order update queue'};
    }
    if (!orderWhatsAppEnabled() || !recipient || !userId || (opts.whatsappForUser && opts.whatsappForUser !== userId)) {
      return { ok: false, skipped: 'No eligible WhatsApp subscriber' };
    }
    return dispatchWhatsApp({event, variables, userId, orderId: opts.orderId, recipient});
  }

  const base = storeOrigin();
  const trackLink = `${base}/help/track?order=${encodeURIComponent(order.orderNumber)}`;
  const itemsSummary = order.items.slice(0, 3)
    .map((i: any) => `${i.quantity}× ${i.product?.name || 'item'}`).join(', ');

  // Common variables across all events
  const baseVars: Record<string, string> = {
    firstName: firstName(customerName),
    orderNumber: order.orderNumber,
    totalRupees: rupees(order.total),
    trackLink,
  };

  switch (opts.event) {
    // ────────────────────────────────────────────────────────────
    case 'ORDER_CONFIRMED':
    case 'ORDER_PLACED': {
      const smsVars = { ...baseVars };
      const waVars = {
        ...baseVars,
        itemsSummary: itemsSummary || `${order.items.length} item(s)`,
        paymentMethod: order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online (Paid)',
      };

      const smsEvent = order.paymentMethod === 'COD' ? 'ORDER_PLACED' : order.paymentStatus === 'PAID' ? 'ORDER_CONFIRMED' : null;
      if (!smsEvent) return {ok:false, skipped:'Awaiting payment'};
      const wa = whatsapp(smsEvent, waVars);
      if (opts.whatsappForUser) return wa;
      const sms = phone ? dispatchSms({
        event: smsEvent,
        recipient: phone,
        variables: smsVars,
        userId, orderId: order.id,
      }) : Promise.resolve({ ok: false, skipped: 'No recipient or confirmed payment' });

      const [smsRes, waRes] = await Promise.allSettled([sms, wa]);
      return { ok: true, sms: smsRes, wa: waRes };
    }

    // ────────────────────────────────────────────────────────────
    case 'ORDER_SHIPPED': {
      const awbNumber = opts.extra?.awbNumber || order.awbNumber || 'not yet available';
      const courier   = opts.extra?.courier || order.courier || 'Courier partner';
      const expectedDelivery = opts.extra?.expectedDelivery || 'awaiting courier confirmation';
      const trackLinkShipped = order.trackingUrl || trackLink;

      const smsVars = { ...baseVars, awbNumber, courier, trackLink: trackLinkShipped };
      const waVars = { ...baseVars, awbNumber, courier, expectedDelivery, trackLink: trackLinkShipped };

      const wa = whatsapp('ORDER_SHIPPED', waVars);
      if (opts.whatsappForUser) return wa;
      const sms = phone ? dispatchSms({
        event: 'ORDER_SHIPPED', recipient: phone, variables: smsVars,
        userId, orderId: order.id,
      }) : Promise.resolve({ skipped: true });
      const [s, w] = await Promise.allSettled([sms, wa]);
      return { ok: true, sms: s, wa: w };
    }

    // ────────────────────────────────────────────────────────────
    case 'ORDER_OUT_FOR_DELIVERY': {
      const awbNumber = opts.extra?.awbNumber || order.awbNumber || 'not yet available';
      const smsVars = { firstName: baseVars.firstName, orderNumber: baseVars.orderNumber };
      const waVars  = { ...smsVars, awbNumber };
      const wa = whatsapp('ORDER_OUT_FOR_DELIVERY', waVars);
      if (opts.whatsappForUser) return wa;
      const sms = phone ? dispatchSms({
        event: 'ORDER_OUT_FOR_DELIVERY', recipient: phone, variables: smsVars,
        userId, orderId: order.id,
      }) : Promise.resolve({ skipped: true });
      const [s, w] = await Promise.allSettled([sms, wa]);
      return { ok: true, sms: s, wa: w };
    }

    // ────────────────────────────────────────────────────────────
    case 'ORDER_DELIVERED': {
      const smsVars = { firstName: baseVars.firstName, orderNumber: baseVars.orderNumber };
      const wa = whatsapp('ORDER_DELIVERED', smsVars);
      if (opts.whatsappForUser) return wa;
      const sms = phone ? dispatchSms({
        event: 'ORDER_DELIVERED', recipient: phone, variables: smsVars,
        userId, orderId: order.id,
      }) : Promise.resolve({ skipped: true });
      const [s, w] = await Promise.allSettled([sms, wa]);
      return { ok: true, sms: s, wa: w };
    }

    // ────────────────────────────────────────────────────────────
    case 'ORDER_CANCELLED': {
      const refundRupees = opts.extra?.refundRupees || rupees(order.total);
      const refundMethod = opts.extra?.refundMethod || (order.paymentMethod === 'COD' ? 'N/A (COD)' : 'Original payment method');

      const smsVars = { ...baseVars, refundRupees };
      const unpaid = order.paymentStatus === 'PENDING' || order.paymentStatus === 'FAILED';
      const waVars = {
        ...baseVars,
        refundRupees: opts.extra?.refundRupees || (unpaid ? '0' : order.paymentStatus === 'REFUNDED' ? rupees(order.total) : 'awaiting confirmation'),
        refundMethod: unpaid ? 'not applicable' : refundMethod,
        refundEta: unpaid ? 'not applicable' : (opts.extra?.refundEta || 'awaiting confirmation'),
      };
      const wa = whatsapp('ORDER_CANCELLED', waVars);
      if (opts.whatsappForUser) return wa;
      const sms = phone ? dispatchSms({
        event: 'ORDER_CANCELLED', recipient: phone, variables: smsVars,
        userId, orderId: order.id,
      }) : Promise.resolve({ skipped: true });
      const [s, w] = await Promise.allSettled([sms, wa]);
      return { ok: true, sms: s, wa: w };
    }

    default:
      return { ok: false, error: `Unsupported event: ${opts.event}` };
  }
}
