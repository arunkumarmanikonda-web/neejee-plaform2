import test from 'node:test';
import assert from 'node:assert/strict';
import { queueCheckoutReceipt } from '../../lib/notifications/checkout-receipt';
import { readShipmentDetails } from '../../lib/shiprocket';

test('confirmation follows the checkout contact and phone permission is scoped to that number', async()=>{
  let rows:any[]=[];
  const tx:any={user:{findUnique:async()=>({phone:'+919900000001',smsOptIn:true,whatsappOptIn:true})},
    notificationDispatch:{createMany:async({data}:any)=>{rows=data;}}};
  const order={id:'order-1',orderNumber:'NEE-1',userId:'user-1',total:100,paymentMethod:'RAZORPAY'};
  const contact={name:'Test Buyer',phone:'9900000002',email:'checkout@example.test'};
  await queueCheckoutReceipt(tx,order,contact);
  assert.deepEqual(rows.map(r=>[r.channel,r.status,r.recipient]),[['EMAIL','pending',contact.email],['SMS','skipped',contact.phone],['WHATSAPP','skipped',contact.phone]]);
  const keys=rows.map(r=>r.id);
  await queueCheckoutReceipt(tx,order,{...contact,whatsapp:true,sms:true});
  assert.deepEqual(rows.map(r=>r.status),['pending','pending','pending']);
  assert.deepEqual(rows.map(r=>r.id),keys);
});
test('carrier shipment, waybill, pickup request and confirmed collection are distinct',()=>{
  const read=(fields:object)=>readShipmentDetails({data:{id:777,order_id:888,...fields}},'777','888');
  assert.equal(read({status:11}).carrierStatus,'PENDING');
  assert.equal(read({status:3}).pickupState,'SCHEDULED');
  assert.equal(read({status:20}).pickupState,'ISSUE');
  assert.equal(read({status:'NEW'}).pickupState,'NOT_CONFIRMED');
  assert.equal(read({status:'AWB ASSIGNED',awb:'XYZ-123'}).pickupState,'NOT_CONFIRMED');
  assert.equal(read({status:'PICKUP QUEUE'}).pickupState,'REQUESTED');
  assert.equal(read({status:'PICKUP SCHEDULED',pickup_scheduled_date:'2026-12-07'}).pickupDate,'2026-12-07');
  assert.equal(read({status:'PICKUP ERROR',pickup_scheduled_date:'2026-12-07'}).pickupState,'ISSUE');
  assert.throws(()=>readShipmentDetails({data:{id:456}},'777','888'));
});
