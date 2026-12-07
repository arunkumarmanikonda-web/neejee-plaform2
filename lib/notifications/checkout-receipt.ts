import {orderItemSummary} from '@/lib/whatsapp/order-summary';
import { milestonePrefix, milestoneStage, milestonesLive, queueOrderUpdate } from './whatsapp-milestones';
import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { storeOrigin } from '@/lib/store-origin';
import { invoiceTokenFor } from '@/lib/finance/invoice-token';
import { sendResendEmail, resolveResendKey } from '@/lib/seller-onboarding/transactional-email';
import { renderTemplate } from './templates';
import { fast2smsAdapter } from './channels/fast2sms';
import { aisensyAdapter } from './channels/aisensy';
import type { DispatchRecord } from './types';

type ReceiptContact = {email:string;phone:string;name:string;sms?:boolean;whatsapp?:boolean};
type ReceiptOrder = {id:string;orderNumber:string;userId:string|null;paymentMethod:string|null;total:number};
const TEMPLATE = 'checkout_receipt';
export const receiptFilter = {templateName:TEMPLATE};
const managed = {OR:[receiptFilter,{templateName:{startsWith:milestonePrefix}}]};

const phoneDigits = (p:string|null) => (p || '').replace(/\D/g,'').replace(/^(?:91)(?=\d{10}$)/,'');

export async function queueCheckoutReceipt(tx:Prisma.TransactionClient,order:ReceiptOrder,contact:ReceiptContact) {
  const user = order.userId ? await tx.user.findUnique({where:{id:order.userId},select:{phone:true,smsOptIn:true,whatsappOptIn:true,notificationPref:{select:{smsOptIn:true,whatsappOptIn:true}}}}) : null;
  const samePhone = Boolean(user?.phone && phoneDigits(user.phone) === phoneDigits(contact.phone));
  const prefs = user?.notificationPref || user;
  const event = order.paymentMethod === 'COD' ? 'ORDER_PLACED' : 'ORDER_CONFIRMED';
  const channels = [
    {channel:'EMAIL',recipient:contact.email.trim(),allow:true},
    {channel:'SMS',recipient:contact.phone,allow:typeof contact.sms==='boolean'?contact.sms:(samePhone && prefs?.smsOptIn === true)},
    {channel:'WHATSAPP',recipient:contact.phone,allow:typeof contact.whatsapp==='boolean'?contact.whatsapp:(samePhone && prefs?.whatsappOptIn === true)},
  ];
  await tx.notificationDispatch.createMany({skipDuplicates:true,data:channels.map(({channel,recipient,allow})=>({
    id:'receipt_'+createHash('sha256').update(JSON.stringify([order.id,channel])).digest('hex'),
    ...receiptFilter,event,channel,recipient,orderId:order.id,userId:order.userId,attempt:0,maxAttempts:3,
    status:allow && recipient?'pending':'skipped',
    errorMessage:!recipient?'Checkout contact missing':!allow?'Updates were not selected for this order':null,
    payloadJson:{customerName:contact.name,...(channel==='WHATSAPP'?{whatsappUpdates:allow}: {})},
  }))});
  if (order.paymentMethod !== 'COD') {
    const wa = channels.find(entry => entry.channel==='WHATSAPP')!;
    await queueOrderUpdate(tx,order.id,'paid',{recipient:wa.recipient,allowed:wa.allow,name:contact.name,userId:order.userId});
  }
}

export async function processCheckoutReceipt(id:string) {
  const row=await prisma.notificationDispatch.findUnique({where:{id}});
  const stage = milestoneStage(row?.templateName || '');
  if(!row || (row.templateName!==TEMPLATE && !stage) || row.status!=='pending' || !row.orderId || (row.nextRetryAt && row.nextRetryAt>new Date())) return;
  const order=await prisma.order.findUnique({where:{id:row.orderId},select:{id:true,orderNumber:true,paymentMethod:true,paymentStatus:true,status:true,total:true,courier:true,pickupState:true,items:{select:{quantity:true,product:{select:{name:true,shortName:true}}}}}});
  if(!order) return;
  if (stage === 'paid') {
    const receipt = await prisma.notificationDispatch.findFirst({where:{orderId:order.id,...receiptFilter,channel:'WHATSAPP'},select:{status:true}});
    if (receipt && ['pending','sending'].includes(receipt.status)) return;
  }
  const claim=await prisma.notificationDispatch.updateMany({where:{id,status:'pending',attempt:row.attempt},data:{status:'sending',attempt:{increment:1},nextRetryAt:null}});
  if(!claim.count) return;
  const finish=(data:Prisma.NotificationDispatchUpdateManyMutationInput)=>prisma.notificationDispatch.updateMany({where:{id,status:'sending'},data});
  const collected = order.pickupState === 'COLLECTED';
  const awaitingPickup = order.status === 'PACKED' && !collected;
  const inTransit = order.status !== 'DELIVERED' && (collected || ['SHIPPED','OUT_FOR_DELIVERY'].includes(order.status));
  const superseded = (stage === 'packed' && !awaitingPickup) || (stage === 'shipped' && !inTransit);
  const closed = ['CANCELLED','CANCELLED_BUG','REFUNDED','RETURNED'].includes(order.status);
  if (superseded || closed || (order.paymentMethod!=='COD' && order.paymentStatus!=='PAID')) {
    await finish({status:'skipped',errorMessage:'Order no longer eligible for confirmation'});return;
  }
  const retry=(message:string,wait=300_000)=>finish(row.attempt+1<row.maxAttempts ? {status:'pending',errorMessage:message,nextRetryAt:new Date(Date.now()+wait)} : {status:'failed',errorMessage:message});
  try {
    const event=stage==='packed'?'ORDER_PACKED':stage==='shipped'?'ORDER_SHIPPED':stage==='paid'?'ORDER_CONFIRMED':order.paymentMethod==='COD'?'ORDER_PLACED':'ORDER_CONFIRMED';
    const payload=row.payloadJson as {customerName?:string}|null;
    const customerName=payload?.customerName || 'Customer';
    const variables={customerName,firstName:(/^(customer|guest|user)$/i.test(customerName.trim())?'there':customerName.trim().split(/\s+/)[0]) || 'there',courier:order.courier || 'our courier partner',orderNumber:order.orderNumber,totalRupees:(order.total/100).toLocaleString('en-IN',{maximumFractionDigits:2}),
      trackLink:storeOrigin()+'/help/track?order='+encodeURIComponent(order.orderNumber),paymentMethod:order.paymentMethod==='COD'?'Cash on delivery':'Online (paid)',
      itemsSummary:row.channel==='WHATSAPP' ? orderItemSummary(order.items) : order.items.slice(0,3).map(item=>item.quantity+' × '+item.product.name).join(', ').slice(0,350)};
    if(row.channel==='EMAIL') {
      if(!resolveResendKey()){await retry('Email sending key missing');return;}
      const invoiceUrl=storeOrigin()+'/api/orders/'+encodeURIComponent(order.orderNumber)+'/invoice?auto=0&token='+invoiceTokenFor(order.id);
      const email=renderTemplate(event,{...variables,invoiceUrl,totalPaise:order.total});
      const sent=await sendResendEmail({to:row.recipient,...email,idempotencyKey:id});
      if(!sent.id) {await finish({status:'review',errorMessage:'Email provider returned no receipt'});return;}
      await finish({status:'sent',providerRequestId:sent.id,sentAt:new Date(),errorMessage:null});return;
    }
    const adapter=row.channel==='SMS'?fast2smsAdapter:aisensyAdapter;
    if(!adapter.isConfigured()){await retry(adapter.name+' is not configured',3600000);return;}
    const dispatch:DispatchRecord={id,channel:adapter.channel,event,recipient:row.recipient,templateName:row.templateName!,variables,status:'queued',attempt:row.attempt+1,orderId:order.id};
    const result=await adapter.send(dispatch);
    if(result.ok) await finish({status:'sent',providerRequestId:result.providerRequestId||null,sentAt:new Date(),errorMessage:null});
    else if(result.rateLimited) await retry('Provider rate limited the request',Math.max(300000,result.retryAfterMs||0));
    else await finish({status:result.submissionRejected||result.permanentFailure?'failed':'review',errorMessage:(result.errorMessage||'Submission unconfirmed').slice(0,250)});
  } catch {
    if(row.channel==='EMAIL' && Date.now()-row.createdAt.getTime()<20*3600000) await retry('Email provider has not confirmed submission');
    else await finish({status:'review',errorMessage:'Submission unconfirmed. Check the provider before resending.'});
  }
}

export async function deliverCheckoutReceipts(orderId?:string) {
  // A terminated worker may have submitted already. Phone submissions lack an idempotency key.
  const stale={...managed,status:'sending',updatedAt:{lt:new Date(Date.now()-300000)}};
  await prisma.notificationDispatch.updateMany({where:{...stale,channel:{in:['SMS','WHATSAPP']}},data:{status:'review',errorMessage:'Confirmation interrupted. Check the provider before resending.'}});
  await prisma.notificationDispatch.updateMany({where:{...stale,channel:'EMAIL',attempt:{lt:3},createdAt:{gt:new Date(Date.now()-20*3600000)}},data:{status:'pending'}});
  const due=await prisma.notificationDispatch.findMany({where:{AND:[managed],orderId,status:'pending',OR:[{nextRetryAt:null},{nextRetryAt:{lte:new Date()}}]},select:{id:true,templateName:true},orderBy:{createdAt:'asc'},take:24});
  await Promise.all(due.filter(row=>row.templateName===TEMPLATE).map(row=>processCheckoutReceipt(row.id)));
  await Promise.all(due.filter(row=>row.templateName!==TEMPLATE).map(row=>processCheckoutReceipt(row.id)));
}

export async function flushOrderUpdates(orderId:string) {
  if (milestonesLive()) await deliverCheckoutReceipts(orderId).catch(()=>console.warn('[notifications] order update queued'));
}

/** Sent is provider acceptance. Promote only when the matching provider reports delivery. */
export async function refreshReceiptReports() {
  const rows=await prisma.notificationDispatch.findMany({where:{...receiptFilter,channel:{in:['EMAIL','SMS']},status:'sent',providerRequestId:{not:null},createdAt:{gt:new Date(Date.now()-86400000)}},select:{id:true,recipient:true,channel:true,providerRequestId:true},orderBy:{updatedAt:'asc'},take:6});
  await Promise.allSettled(rows.map(async row=>{
    const email=row.channel==='EMAIL';
    const key=email?resolveResendKey():process.env.FAST2SMS_API_KEY;
    if(!key || !row.providerRequestId)return;
    const res=await fetch((email?'https://api.resend.com/emails/':'https://www.fast2sms.com/dev/dlr/')+encodeURIComponent(row.providerRequestId),{headers:{Authorization:email?'Bearer '+key:key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!res.ok)return;
    const data=await res.json();
    let event='';
    if(email && data.id===row.providerRequestId) event=String(data.last_event || '').toLowerCase();
    if(!email && Array.isArray(data.data)){
      const group=data.data.find((g:any)=>g.request_id===row.providerRequestId);
      const report=Array.isArray(group?.delivery_status)?group.delivery_status.find((r:any)=>phoneDigits(String(r.mobile))===phoneDigits(row.recipient)):null;
      event=String(report?.status || '').toLowerCase();
    }
    const delivered=['delivered','delivrd','opened','clicked'].includes(event);
    const failed=['failed','bounced','suppressed','undelivered','undeliv','undeliverable'].includes(event);
    await prisma.notificationDispatch.updateMany({where:{id:row.id,status:'sent'},data:delivered?{status:'delivered',deliveredAt:new Date()}:failed?{status:'failed',errorMessage:'Provider reported '+event}:{updatedAt:new Date()}});
  }));
}
