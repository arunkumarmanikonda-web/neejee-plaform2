import test from 'node:test';
import assert from 'node:assert/strict';
import { customerProgress } from '../../lib/shipping/customer-progress';
import { renderTemplate } from '../../lib/notifications/templates';
import { fast2smsAdapter } from '../../lib/notifications/channels/fast2sms';

const waiting = {status:'CONFIRMED', pickupState:'NOT_CONFIRMED', courier:null, awbNumber:null, shiprocketShipmentId:'12345', trackingUrl:null};

test('tracking distinguishes a created shipment, collection and delivery', () => {
  assert.equal(customerProgress(waiting).url, null);
  assert.match(customerProgress(waiting).detail, /awaiting courier pickup/);
  assert.equal(customerProgress({...waiting, status:'PACKED', pickupState:'SCHEDULED', awbNumber:'ABC123'}).url, null);
  assert.equal(customerProgress({...waiting, status:'SHIPPED', awbNumber:'12345'}).url, null);
  assert.equal(customerProgress({...waiting, status:'SHIPPED', awbNumber:'ABC123'}).url, 'https://shiprocket.co/tracking/ABC123');
  assert.equal(customerProgress({...waiting, status:'CANCELLED', pickupState:'COLLECTED', awbNumber:'ABC123'}).url, null);
});

test('paid and cash-on-delivery email receipts lead to the specific order', () => {
  for (const event of ['ORDER_PLACED','ORDER_CONFIRMED'] as const) {
    const receipt = renderTemplate(event,{firstName:'Arun',orderNumber:'NEE-ONE',itemsSummary:'1 × Saree <silk>',totalPaise:100});
    assert.match(receipt.html, /Dear Arun,/);
    assert.match(receipt.html, /\/help\/track\?order=NEE-ONE/);
    assert.match(receipt.html, /Saree &lt;silk&gt;/);
    assert.match(receipt.html,event === 'ORDER_PLACED' ? /₹1 is payable on delivery/ : /payment of ₹1/);
  }
});

test('the linked DLT receipt fills the fixed Neejee URL for both payment methods', async (t) => {
  const previous = {...process.env};
  process.env.FAST2SMS_API_KEY = 'test';
  process.env.FAST2SMS_TPL_CHECKOUT_TRACKING = 'approved-example';
  t.after(() => {
    for (const key of ['FAST2SMS_API_KEY','FAST2SMS_TPL_CHECKOUT_TRACKING']) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  });
  t.mock.method(globalThis,'fetch',async (_url: unknown, options: RequestInit) => {
    const form = new URLSearchParams(String(options.body));
    assert.equal(form.get('message'),'approved-example');
    assert.equal(form.get('variables_values'),'Arun|NEE-ONE|NEE-ONE');
    return Response.json({return:true, request_id:'accepted'});
  });
  for (const event of ['ORDER_PLACED','ORDER_CONFIRMED'] as const) {
    const sent = await fast2smsAdapter.send({id:'test',templateName:'checkout_receipt',channel:'SMS',event,recipient:'9900000011',status:'queued',attempt:1,variables:{firstName:'Arun',orderNumber:'NEE-ONE'}});
    assert.equal(sent.ok,true);
  }
});
