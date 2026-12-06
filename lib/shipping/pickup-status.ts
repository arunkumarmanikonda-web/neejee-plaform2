import { queueOrderUpdate } from '@/lib/notifications/whatsapp-milestones';
import { prisma } from '@/lib/prisma';
import { lookupShipment, requestCarrierPickup } from '@/lib/shiprocket';
import { dispatchPayment, trackingLink } from './shiprocket-dispatch';

export async function refreshCarrierStatus(id:string) {
  const order=await prisma.order.findUniqueOrThrow({where:{id}});
  if(!order.shiprocketShipmentId) throw Error('This order has no Shiprocket shipment.');
  const details=await lookupShipment(order.shiprocketShipmentId,order.shiprocketOrderId);
  const copiedShipmentId=order.awbNumber===order.shiprocketShipmentId;
  const clearCopiedWaybill=copiedShipmentId && !details.awb && ['NEW','PENDING','INVOICED'].includes(details.carrierStatus);
  if(order.awbNumber && !copiedShipmentId && details.awb && details.awb!==order.awbNumber) throw Error('The carrier waybill differs from the one on the order.');
  const held=['REQUESTING','CHECK_PICKUP','REQUESTED','SCHEDULED','COLLECTED'].includes(order.pickupState||'');
  const inconclusive=['UNKNOWN','NOT_CONFIRMED'].includes(details.pickupState);
  const resolveAwb=order.shiprocketStage==='CHECK_AWB' && details.awb && order.shiprocketPaymentMode===dispatchPayment(order);
  const safeRetry=order.shiprocketStage==='CHECK_AWB' && !details.awb && ['NEW','INVOICED'].includes(details.carrierStatus) && order.shiprocketPaymentMode===dispatchPayment(order);
  const handoff=details.pickupState==='COLLECTED' && order.pickupState!=='COLLECTED' && ['PLACED','CONFIRMED','PACKED'].includes(order.status);
  const stored=await prisma.$transaction(async tx=>{
    const changed=await tx.order.updateMany({where:{id,shiprocketShipmentId:order.shiprocketShipmentId,awbNumber:order.awbNumber,pickupState:order.pickupState,shiprocketStage:order.shiprocketStage,status:order.status},data:{
    carrierStatus:details.carrierStatus,carrierCheckedAt:new Date(),
    ...(!held || !inconclusive?{pickupState:details.pickupState,pickupDate:details.pickupDate,pickupReference:details.pickupReference}:{}),
    ...(clearCopiedWaybill?{awbNumber:null,trackingUrl:null,courier:null}:{}),
    ...(details.awb?{awbNumber:details.awb,trackingUrl:trackingLink(details.awb),...(details.courier?{courier:details.courier}:{})}:{}),
    ...(resolveAwb||safeRetry?{shiprocketStage:null,shiprocketClaimedAt:null}:{}),
  }});
    if(changed.count && handoff && !['DELIVERED','OUT FOR DELIVERY'].includes(details.carrierStatus)) await queueOrderUpdate(tx,id,'shipped');
    return changed;
  });
  if(!stored.count) throw Error('Dispatch changed. Refresh the order to see its latest status.');
  return details;
}

export async function scheduleCarrierPickup(id:string) {
  const current=await refreshCarrierStatus(id);
  if(current.pickupState!=='NOT_CONFIRMED' || !current.awb) throw Error('Shiprocket must confirm the waybill and show an open shipment before pickup can be requested.');
  const order=await prisma.order.findUniqueOrThrow({where:{id}});
  if(!order.shiprocketShipmentId || !dispatchPayment(order) || order.shiprocketPaymentMode!==dispatchPayment(order) || order.shiprocketStage) throw Error('Review payment and dispatch before requesting pickup.');
  const held=await prisma.order.updateMany({where:{id,pickupState:'NOT_CONFIRMED',awbNumber:current.awb,shiprocketShipmentId:order.shiprocketShipmentId,shiprocketStage:null,status:order.status,paymentStatus:order.paymentStatus},data:{pickupState:'REQUESTING'}});
  if(!held.count) throw Error('A pickup request is already recorded. Refresh the carrier status.');
  try {
    const result=await requestCarrierPickup(order.shiprocketShipmentId);
    await prisma.order.updateMany({where:{id,pickupState:'REQUESTING'},data:{...result,carrierCheckedAt:new Date()}});
    return result;
  } catch(error) {
    await prisma.order.updateMany({where:{id,pickupState:'REQUESTING'},data:{pickupState:'CHECK_PICKUP'}});
    throw error;
  }
}

export async function refreshUnconfirmedShipments() {
  const rows=await prisma.order.findMany({where:{shiprocketShipmentId:{not:null},status:{in:['PLACED','CONFIRMED','PACKED']},
    OR:[{carrierCheckedAt:null},{carrierCheckedAt:{lt:new Date(Date.now()-3600_000)},pickupState:{in:['REQUESTED','CHECK_PICKUP','REQUESTING','UNKNOWN','NOT_CONFIRMED','SCHEDULED']}}]},
    orderBy:{carrierCheckedAt:{sort:'asc',nulls:'first'}},take:4,select:{id:true}});
  await Promise.all(rows.map(async row=>{
    try { await refreshCarrierStatus(row.id); }
    catch(error) { console.warn('[shiprocket] status refresh:',error instanceof Error?error.message:'Lookup did not complete'); }
  }));
}
