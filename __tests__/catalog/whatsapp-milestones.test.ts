import test from 'node:test';
import assert from 'node:assert/strict';
import { aisensyAdapter } from '../../lib/notifications/channels/aisensy';
import { queueOrderUpdate } from '../../lib/notifications/whatsapp-milestones';

test('each checkout milestone uses its approved variables and its own order tracking button', async t => {
  const oldLive=process.env.AISENSY_ORDER_MILESTONES, oldKey=process.env.AISENSY_API_KEY;
  process.env.AISENSY_ORDER_MILESTONES='live'; process.env.AISENSY_API_KEY='example';
  t.after(()=>{for(const [key,value] of [['AISENSY_ORDER_MILESTONES',oldLive],['AISENSY_API_KEY',oldKey]] as const){
    if(value===undefined)delete process.env[key];else process.env[key]=value;
  }});
  const calls:any[]=[];
  t.mock.method(globalThis,'fetch',async (_url:unknown,init:RequestInit)=>{
    calls.push(JSON.parse(String(init.body)));return Response.json({success:true,id:'example'});
  });
  const variables={firstName:'Arun',orderNumber:'NEE-EXAMPLE',totalRupees:'1,499',itemsSummary:'1 × Saree',courier:'Courier'};
  for(const [templateName,event] of [['checkout_receipt','ORDER_CONFIRMED'],['order_update_paid','ORDER_CONFIRMED'],['order_update_packed','ORDER_PACKED'],['order_update_shipped','ORDER_SHIPPED']] as const){
    await aisensyAdapter.send({id:'test',channel:'WHATSAPP',recipient:'9990000000',status:'queued',attempt:1,templateName,event,variables});
  }
  assert.deepEqual(calls.map(c=>[c.campaignName,c.templateParams]),[
    ['neejee_order_received',['Arun','NEE-EXAMPLE','1 × Saree','1,499']],
    ['neejee_payment_received',['Arun','1,499','NEE-EXAMPLE']],
    ['neejee_ready_for_dispatch',['Arun','NEE-EXAMPLE']],
    ['neejee_order_on_its_way',['Arun','NEE-EXAMPLE','Courier']],
  ]);
  for(const c of calls)assert.equal(c.buttons[0].parameters[0].text,'NEE-EXAMPLE');
  const rows:any[]=[];
  const tx:any={notificationDispatch:{createMany:async({data,skipDuplicates}:any)=>{assert.equal(skipDuplicates,true);rows.push(...data);}}};
  const contact={name:'Arun',allowed:true,recipient:'9990000000',userId:null};
  await queueOrderUpdate(tx,'order','packed',contact);await queueOrderUpdate(tx,'order','packed',contact);
  await queueOrderUpdate(tx,'order','shipped',{...contact,allowed:false});
  assert.equal(rows[0].id,rows[1].id);assert.notEqual(rows[0].id,rows[2].id);
  assert.equal(rows[0].status,'pending');assert.equal(rows[2].status,'skipped');
});
