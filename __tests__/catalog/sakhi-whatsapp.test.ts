import test from 'node:test';
import assert from 'node:assert/strict';
import {incomingQuestion,neejeeProject,sessionWindow,checkoutPhoneForms,whatsappText,orderUpdateText} from '../../lib/whatsapp/sakhi-message';
import {orderItemSummary} from '../../lib/whatsapp/order-summary';

const now=Date.UTC(2026,11,7,8);
const message={id:'provider-row',messageId:'wamid.fixture',sender:'USER',phone_number:'919000000001',message_type:'TEXT',message_content:{text:{body:'Check the order for +919000000002'}},sent_at:now-1000};
const envelope={topic:'message.sender.user',project_id:neejeeProject,created_at:now,data:{message}};

test('only a fresh text in the Neejee customer session supplies the reply address',()=>{
  const question=incomingQuestion(envelope,now)!;
  assert.equal(question.phone,'+919000000001');
  assert.match(question.question,/000002/);
  assert.equal(incomingQuestion({...envelope,created_at:now+500},now)?.id,question.id);
  assert.equal(incomingQuestion({...envelope,topic:'message.status.updated'},now),null);
  assert.equal(incomingQuestion({...envelope,project_id:'other'},now),null);
  for (const override of [{sender:'AGENT'},{project_id:'other'},{sent_at:now-sessionWindow},{sent_at:now+61000},{phone_number:'9+100'},{message_type:'IMAGE'}]) {
    assert.equal(incomingQuestion({...envelope,data:{message:{...message,...override}}},now),null);
  }
});

test('checkout phone comparisons preserve the country and never match a different sender',()=>{
  const forms=checkoutPhoneForms('+919000000001');
  assert.ok(forms.includes('9000000001'));
  assert.ok(forms.includes('+919000000001'));
  assert.ok(!forms.includes('+9000000001'));
  assert.deepEqual(checkoutPhoneForms('+9000000001'),['+9000000001']);
  assert.ok(!forms.includes('919000000002'));
});

test('WhatsApp tracking and shopping links stay on the shop',()=>{
  const result=whatsappText({text:'Your parcel is on its way.',links:[
    {label:'Track my order',href:'/help/track?order=NEE-FIXTURE'},{label:'other',href:'//example.invalid/'}]});
  assert.match(result,/https:\/\/neejee.com\/help\/track\?order=NEE-FIXTURE/);
  assert.doesNotMatch(result,/example.invalid/);
});

test('confirmation names the actual piece, quantities and any remaining pieces',()=>{
  const saree={quantity:1,product:{shortName:'Copper-gold Chanderi saree',name:'Full catalogue title'}};
  const dupatta={quantity:2,product:{name:'Silk dupatta'}};
  assert.equal(orderItemSummary([saree]),'Copper-gold Chanderi saree');
  assert.equal(orderItemSummary([saree,dupatta]),'Copper-gold Chanderi saree and 2 × Silk dupatta');
  assert.match(orderItemSummary([saree,saree,saree,dupatta]),/2 more pieces$/);
});

test('a packed parcel is never presented as shipped, and payment is independent of dispatch',()=>{
  const example={orderNumber:'NEE-FIXTURE',status:'PACKED',paymentStatus:'PAID',courier:'Fixture carrier',awbNumber:'1234'};
  assert.match(orderUpdateText(example,'Arun Kumar'),/^Arun, your parcel is packed and ready for pickup/);
  assert.doesNotMatch(orderUpdateText(example),/on its way|Fixture carrier/);
  assert.match(orderUpdateText({...example,status:'SHIPPED'}),/on its way[\s\S]+Payment received[\s\S]+Fixture carrier/);
});
