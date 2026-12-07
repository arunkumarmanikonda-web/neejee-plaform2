import {createHash} from 'node:crypto';
import type {PitariReply} from '../pitari';

export const neejeeProject = '6a35271153ef1f602d742528';
export const sessionWindow = 24 * 60 * 60 * 1000;
export type IncomingQuestion = {id:string; phone:string; question:string; receivedAt:number; name?:string};

function record(value:unknown): Record<string,unknown> {
  return value && typeof value === 'object' ? value as Record<string,unknown> : {};
}

// Call only after verifying the HMAC over the original request body.
export function incomingQuestion(envelope:unknown, now=Date.now()): IncomingQuestion | null {
  const event=record(envelope), data=record(event.data), message=record(data.message);
  if (event.topic!=='message.sender.user' || event.project_id!==neejeeProject ||
      (message.project_id!=null && message.project_id!==neejeeProject) ||
      (message.sender!=null && String(message.sender).toUpperCase()!=='USER') ||
      message.message_type!=='TEXT') return null;
  const content=record(message.message_content);
  const value=content.text ?? content.body;
  const question=typeof value==='string' ? value : record(value).body;
  const phone=message.phone_number;
  const identifier=message.messageId || message.id;
  const receivedAt=Number(message.sent_at || event.created_at);
  if (typeof phone!=='string' || !/^\+?[1-9]\d{7,14}$/.test(phone) ||
      typeof identifier!=='string' || !identifier.trim() || identifier.length>512 ||
      typeof question!=='string' || !question.trim() || !Number.isSafeInteger(receivedAt) ||
      receivedAt<=now-sessionWindow || receivedAt>now+60_000) return null;
  const id='sakhi_wa_'+createHash('sha256').update(neejeeProject+'\n'+identifier).digest('hex');
  const name=record(data.contact).name;
  return {id, phone:'+'+phone.replace(/^\+/,''), question:question.trim().slice(0,4096), receivedAt,
    ...(typeof name==='string' ? {name:name.trim().slice(0,60)} : {})};
}

export function checkoutPhoneForms(phone:string) {
  const digits=phone.slice(1);
  if (/^91[6-9]\d{9}$/.test(digits)) return [phone,digits,digits.slice(2),'0'+digits.slice(2)];
  return /^[6-9]\d{9}$/.test(digits) ? [phone] : [phone,digits];
}

export function whatsappText(answer:PitariReply) {
  const links=answer.links.flatMap(link=>{
    if (!link.href.startsWith('/') || link.href.startsWith('//')) return [];
    const url=new URL(link.href,'https://neejee.com');
    return url.origin==='https://neejee.com' ? [link.label+' — '+url.href] : [];
  }).slice(0,4);
  return [answer.text,...links].join('\n\n').slice(0,4096);
}

export function orderUpdateText(order:{orderNumber:string;status:string;paymentStatus:string;courier:string|null;awbNumber:string|null},name?:string) {
  const first=name?.trim().split(/\s+/)[0];
  const hi=first && /^[\p{L}\p{M}'’-]{1,32}$/u.test(first) && !/^(guest|customer|user|admin)$/i.test(first) ? first+', ' : '';
  const stage:Record<string,string>={
    PLACED:'we’ve received your order.',CONFIRMED:'your order is confirmed.',PACKED:'your parcel is packed and ready for pickup.',
    SHIPPED:'your parcel is on its way.',OUT_FOR_DELIVERY:'your parcel is out for delivery.',
    DELIVERED:'your parcel is marked as delivered. I hope you’re enjoying your pick.',
    CANCELLED:'your order has been cancelled.',CANCELLED_BUG:'your order has been cancelled.',
    RETURNED:'your order is marked as returned.',REFUNDED:'your order is marked as refunded.',
  };
  const sentence=stage[order.status] || 'you can see the latest update on the tracking page.';
  const lines=[hi?hi+sentence:sentence[0].toUpperCase()+sentence.slice(1),'Order '+order.orderNumber];
  const payment:Record<string,string>={PAID:'Payment received.',PENDING:'Payment is pending.',FAILED:'Payment was unsuccessful.',REFUNDED:'Payment refunded.',PARTIALLY_REFUNDED:'Part of your payment has been refunded.'};
  if (payment[order.paymentStatus]) lines.push(payment[order.paymentStatus]);
  if (['SHIPPED','OUT_FOR_DELIVERY','DELIVERED'].includes(order.status) && order.courier) lines.push('Courier: '+order.courier+(order.awbNumber?' · '+order.awbNumber:''));
  return lines.join('\n');
}
