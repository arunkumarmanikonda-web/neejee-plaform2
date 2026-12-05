import type { NotificationEvent } from './types';

export const orderWhatsAppCampaigns = {
  ORDER_PLACED: 'order_placed',
  ORDER_SHIPPED: 'order_shipped',
  ORDER_OUT_FOR_DELIVERY: 'out_for_delivery',
  ORDER_DELIVERED: 'order_delivered',
  ORDER_CANCELLED: 'order_cancelled',
} as const satisfies Partial<Record<NotificationEvent, string>>;

export type TestableOrderEvent = keyof typeof orderWhatsAppCampaigns;

export function isTestableOrderEvent(event: unknown): event is TestableOrderEvent {
  return typeof event === 'string' && Object.hasOwn(orderWhatsAppCampaigns, event);
}
