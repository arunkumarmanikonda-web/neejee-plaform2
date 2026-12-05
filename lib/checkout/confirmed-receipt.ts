const activeOrderStates = new Set(['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']);

type Receipt = { orderNumber?: string; status?: string; paymentMethod?: string; paymentStatus?: string };

export function confirmedReceipt(order: Receipt | null | undefined, reference: string): boolean {
  if (!reference || order?.orderNumber !== reference || !activeOrderStates.has(order.status || '')) return false;
  return order.paymentStatus === 'PAID' || (order.paymentMethod === 'COD' && order.paymentStatus === 'PENDING');
}
