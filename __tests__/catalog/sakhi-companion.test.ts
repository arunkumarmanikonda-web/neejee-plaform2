import test from 'node:test';
import assert from 'node:assert/strict';
import { chatLanguage, socialIntent, socialStarter } from '../../lib/sakhi-language';
import { styleTip } from '../../lib/sakhi-advice';
import { orderQuestion, answerOrder } from '../../lib/sakhi-orders';
import { sakhiCompliment, replyToCompliment } from '../../lib/sakhi-compliments';
import { monthDay, welcomeFor } from '../../lib/sakhi-profile';
import { readyToShop } from '../../lib/catalog/ready-to-shop';
import { buildProductReadModel } from '../../lib/catalog/product-read';

const member={name:'Nidhi Kumar',email:'shopper@example.test',phone:'+919999999999',dateOfBirth:null,anniversaryAt:null};
test('a known customer is invited to share only unknown details',()=>{
  assert.deepEqual(welcomeFor(member,undefined).missing,['birthday','anniversary']);
  const incomplete=welcomeFor({...member,name:'Customer',phone:null,email:'user_919999999999@neejee.local'},undefined);
  assert.deepEqual(incomplete.missing,['name','email','phone','birthday','anniversary']);
  const linked=welcomeFor({...member,name:'Guest',email:'user_919999999999@neejee.local',phone:null},undefined,new Date(),
    {displayName:'Nidhi Kumar',primaryEmail:'member@example.test',primaryPhone:'+919999999990'});
  assert.equal(linked.name,'Nidhi');assert.deepEqual(linked.missing,['birthday','anniversary']);
});
test('wishes respect the India date boundary and combine coincident occasions',()=>{
  const now=new Date('2026-11-28T18:31:00Z');
  const data=welcomeFor({...member,dateOfBirth:new Date('1995-11-29T00:00:00Z')},{birthday:null,anniversary:'11-29'},now);
  assert.equal(data.day,'2026-11-29');assert.match(data.wish,/birthday and happy anniversary, Nidhi/);assert.deepEqual(data.missing,[]);
  assert.equal(welcomeFor(member,{birthday:'11-29',anniversary:null},new Date('2026-11-28T18:29:59Z')).wish,'');
});
test('month/day accepts leap day without storing a year and rejects impossible dates',()=>{
  for (const v of ['02-29','11-30','12-31']) assert.equal(monthDay(v),v);
  for (const v of ['02-30','04-31','13-01','00-15','02-00','1990-02-12','2-2',undefined]) assert.equal(monthDay(v),null);
});
test('available-first sort respects live inventory, listing mode and remaining edition size',()=>{
  const ready=(extra:Record<string,unknown>)=>readyToShop(buildProductReadModel({id:'p',name:'Fixture',sellingPrice:12300,variants:[{id:'v',inventory:2}],...extra},'public_api',new Date()));
  assert.equal(ready({}),true);assert.equal(ready({catalogueCtaMode:'ENQUIRE'}),false);assert.equal(ready({variants:[]}),false);
  assert.equal(ready({fulfilmentMode:'PREORDER'}),false);
  assert.equal(ready({fulfilmentMode:'LIMITED_DROP',editionSize:1,editionSold:1}),false);
});

test('Sakhi recognises personal compliments and preserves a shopping follow-up',()=>{
  assert.equal(sakhiCompliment('You’re so sweet, Sakhi!')?.remaining,'');
  assert.equal(sakhiCompliment('I love your smile! Where is my order?')?.remaining,'Where is my order');
  assert.equal(sakhiCompliment('Aap bahut pyaari ho!')?.language,'hinglish');
  assert.equal(sakhiCompliment('आप बहुत प्यारी हैं।')?.language,'hi');
  assert.equal(sakhiCompliment('Show me a beautiful saree'),null);
  assert.equal(sakhiCompliment('You are not helpful'),null);
  const first=replyToCompliment('en','');
  assert.notEqual(replyToCompliment('en',first),first);
});

test('Sakhi follows language preference and can listen, style and handle orders in Hinglish',async()=>{
  assert.equal(chatLanguage('Auto','Yaar, aaj mood off hai',[]),'Hinglish');
  assert.equal(chatLanguage('Auto','and then?',[{question:'Hinglish mein bolo'}]),'Hinglish');
  assert.equal(chatLanguage('Auto','Speak English',[{question:'Hinglish mein bolo'}]),'English');
  assert.equal(chatLanguage('Telugu','Hi',[]),'Telugu');
  assert.equal(chatLanguage('Auto','আড্ডা',[]),'Bengali');
  assert.equal(socialIntent('Aaj mera mood off hai'),'listen');
  assert.equal(socialIntent('Chalo thodi gupshup karein'),'gossip');
  assert.match(socialStarter('listen','Hinglish'),/sun rahi/);
  assert.match(styleTip('blouse','Hinglish'),/karke dekho/);
  for (const q of ['Mera order kahan hai?','నా ఆర్డర్ ఎక్కడ?','আমার অর্ডার কোথায়?','எனது ஆர்டர் எங்கே?']) assert.ok(orderQuestion(q));
  const guest=await answerOrder(undefined,orderQuestion('mera order kahan hai')!,async()=>{throw Error('guest lookup');},'Hinglish');
  assert.match(guest.text,/Sign in kar lijiye/);
});
