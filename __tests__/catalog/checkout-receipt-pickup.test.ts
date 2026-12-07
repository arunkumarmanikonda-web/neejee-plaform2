import test from 'node:test';
import assert from 'node:assert/strict';
import { queueCheckoutReceipt } from '../../lib/notifications/checkout-receipt';
import { fast2smsAdapter } from '../../lib/notifications/channels/fast2sms';
import { readShipmentDetails } from '../../lib/shiprocket';

for (const milestones of ['off', 'live']) {
  test('checkout contact and phone consent with WhatsApp milestones ' + milestones, async t=>{
    const original = process.env.AISENSY_ORDER_MILESTONES;
    process.env.AISENSY_ORDER_MILESTONES = milestones;
    t.after(() => {
      if (original === undefined) delete process.env.AISENSY_ORDER_MILESTONES;
      else process.env.AISENSY_ORDER_MILESTONES = original;
    });
    const rows:any[]=[];
    const tx:any={user:{findUnique:async()=>({phone:'+919900000001',smsOptIn:true,whatsappOptIn:true})},
      notificationDispatch:{createMany:async({data}:any)=>{rows.push(...data);}}};
    const order={id:'order-1',orderNumber:'NEE-1',userId:'user-1',total:100,paymentMethod:'RAZORPAY'};
    const contact={name:'Test Buyer',phone:'9900000002',email:'checkout@example.test'};
    await queueCheckoutReceipt(tx,order,contact);
    const expected = [['EMAIL','pending',contact.email],['SMS','skipped',contact.phone],['WHATSAPP','skipped',contact.phone]];
    if (milestones === 'live') expected.push(['WHATSAPP','skipped',contact.phone]);
    assert.deepEqual(rows.map(r=>[r.channel,r.status,r.recipient]),expected);
    assert.equal(rows.filter(r=>r.templateName==='order_update_paid').length,milestones==='live'?1:0);
    const keys=rows.map(r=>r.id);
    rows.length=0;
    await queueCheckoutReceipt(tx,order,{...contact,whatsapp:true,sms:true});
    assert.deepEqual(rows.map(r=>r.status),expected.map(()=>'pending'));
    assert.deepEqual(rows.map(r=>r.id),keys);
  });
}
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

test('checkout SMS authenticates its POST and records the provider reference',async (t)=>{
  const original={key:process.env.FAST2SMS_API_KEY,template:process.env.FAST2SMS_TPL_ORDER_CONFIRMED};
  process.env.FAST2SMS_API_KEY='fake-test-key';
  process.env.FAST2SMS_TPL_ORDER_CONFIRMED='219001';
  try {
    t.mock.method(globalThis,'fetch',async (_url:unknown,options:RequestInit)=>{
      assert.equal(new Headers(options.headers).get('authorization'),'fake-test-key');
      const form=new URLSearchParams(String(options.body));
      assert.equal(form.has('authorization'),false);
      assert.equal(form.get('variables_values'),'Buyer|NEE-EXAMPLE');
      return Response.json({return:true,request_id:'example-reference'});
    });
    const result=await fast2smsAdapter.send({id:'test',channel:'SMS',event:'ORDER_CONFIRMED',recipient:'9900000011',status:'queued',attempt:1,variables:{firstName:'Buyer',orderNumber:'NEE-EXAMPLE'}});
    assert.equal(result.providerRequestId,'example-reference');
  } finally {
    if(original.key==null)delete process.env.FAST2SMS_API_KEY;else process.env.FAST2SMS_API_KEY=original.key;
    if(original.template==null)delete process.env.FAST2SMS_TPL_ORDER_CONFIRMED;else process.env.FAST2SMS_TPL_ORDER_CONFIRMED=original.template;
  }
});
