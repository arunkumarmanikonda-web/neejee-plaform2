import { trackingLink, validAwb } from './shiprocket-dispatch';

type Order = {
  status: string; pickupState: string | null; awbNumber: string | null;
  courier: string | null; trackingUrl: string | null; shiprocketShipmentId: string | null;
};

const orderLabels: Record<string, string> = {
  PLACED: 'Order received', CONFIRMED: 'Order confirmed', PACKED: 'Packed',
  SHIPPED: 'Shipped', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Delivered',
  RETURNED: 'Returned', REFUNDED: 'Refunded', CANCELLED: 'Cancelled', CANCELLED_BUG: 'Cancelled',
};

export function customerProgress(order: Order) {
  const status = orderLabels[order.status] || 'Order received';
  const closed = ['CANCELLED', 'CANCELLED_BUG', 'RETURNED', 'REFUNDED'].includes(order.status);
  const travelling = !closed && (['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(order.status) || order.pickupState === 'COLLECTED');
  const awb = validAwb(order.awbNumber) && order.awbNumber !== order.shiprocketShipmentId ? order.awbNumber : null;
  let url: string | null = null;
  if (travelling && awb && order.shiprocketShipmentId) url = trackingLink(awb);
  else if (travelling && order.trackingUrl && (!order.shiprocketShipmentId || awb)) {
    try {
      const parsed = new URL(order.trackingUrl);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) url = parsed.href;
    } catch { /* No usable carrier link yet. */ }
  }

  let detail = 'We’ve received your order. Courier details will appear here when your parcel is on its way.';
  if (closed) detail = '';
  else if (order.status === 'DELIVERED') detail = 'Your parcel has been delivered.';
  else if (order.status === 'OUT_FOR_DELIVERY') detail = 'Your parcel is out for delivery.';
  else if (travelling) detail = 'Your parcel is with the courier.';
  else if (order.pickupState === 'SCHEDULED') detail = 'Courier pickup is scheduled.';
  else if (order.pickupState === 'REQUESTED') detail = 'Pickup has been requested. We’re waiting for the courier to confirm a date.';
  else if (order.pickupState === 'NOT_CONFIRMED') detail = 'Your parcel is awaiting courier pickup.';
  else if (order.status === 'PACKED') detail = 'Your order is packed and awaiting dispatch.';

  return { status, detail, courier: travelling ? order.courier : null, awb: travelling ? awb : null, url };
}
export type ShipmentProgress = ReturnType<typeof customerProgress>;
