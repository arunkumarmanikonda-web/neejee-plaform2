import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { orderWhatsAppPhone } from './order-whatsapp';

export const milestoneTemplates = {
  received: {campaign:'neejee_order_received', fields:['firstName','orderNumber','itemsSummary','totalRupees']},
  paid: {campaign:'neejee_payment_received', fields:['firstName','totalRupees','orderNumber']},
  packed: {campaign:'neejee_ready_for_dispatch', fields:['firstName','orderNumber']},
  shipped: {campaign:'neejee_order_on_its_way', fields:['firstName','orderNumber','courier']},
} as const;

export type Stage = keyof typeof milestoneTemplates;
export const milestonePrefix = 'order_update_';
export const milestonesLive = () => process.env.AISENSY_ORDER_MILESTONES === 'live';
export function milestoneStage(template: string): Stage | null {
  if (!template.startsWith(milestonePrefix)) return null;
  const stage = template.slice(milestonePrefix.length);
  return Object.hasOwn(milestoneTemplates, stage) ? stage as Stage : null;
}
type Contact = { recipient: string; name: string; userId: string | null; allowed: boolean };
const samePhone = (a: string, b: string) => a.replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'') === b.replace(/\D/g,'').replace(/^91(?=\d{10}$)/,'');

export async function queueOrderUpdate(tx: Prisma.TransactionClient, orderId: string, stage: Exclude<Stage,'received'>, contact?: Contact) {
  if (!milestonesLive()) return;
  if (!contact) {
    const order = await tx.order.findUnique({where:{id:orderId}, select:{userId:true,guestName:true,
      address:{select:{phone:true,name:true}}, user:{select:{phone:true,name:true,whatsappOptIn:true,notificationPref:{select:{whatsappOptIn:true}}}}}});
    if (!order) return;
    const receipt = await tx.notificationDispatch.findFirst({where:{orderId,templateName:'checkout_receipt',channel:'WHATSAPP'},
      select:{recipient:true,payloadJson:true,status:true}});
    const data = receipt?.payloadJson as { customerName?:string; whatsappUpdates?:boolean } | null;
    const recipient = receipt?.recipient || order.address?.phone || order.user?.phone || '';
    const subscriber = orderWhatsAppPhone(order.user);
    const allowed = data?.whatsappUpdates ?? (receipt?.status !== 'skipped' && Boolean(subscriber && samePhone(subscriber,recipient)));
    contact = {recipient, userId:order.userId, name:data?.customerName || order.address?.name || order.guestName || order.user?.name || '',allowed};
  }
  const allowed = contact.allowed && Boolean(contact.recipient);
  const id = 'wa_stage_' + createHash('sha256').update(JSON.stringify([orderId,stage])).digest('hex');
  const event = {paid:'ORDER_CONFIRMED',packed:'ORDER_PACKED',shipped:'ORDER_SHIPPED'}[stage];
  await tx.notificationDispatch.createMany({skipDuplicates:true,data:[{
    id, event, templateName:milestonePrefix+stage, channel:'WHATSAPP', orderId, userId:contact.userId,
    recipient:contact.recipient, payloadJson:{customerName:contact.name},attempt:0,maxAttempts:3,
    status:allowed?'pending':'skipped',errorMessage:allowed?null:'WhatsApp updates were not selected for this order',
  }]});
}
