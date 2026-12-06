import test from 'node:test';
import assert from 'node:assert/strict';
import { sakhiQuickReply } from '../../lib/sakhi-quick-reply';
import { shopHelp } from '../../lib/sakhi-help';

test('Sakhi answers complete shipping and return-policy questions immediately and routes personal questions separately',()=>{
  for(const q of ['What are your shipping charges?', 'What is your return policy?', 'Is cash on delivery available?']) assert.deepEqual(sakhiQuickReply(q,'English'),shopHelp(q));
  for(const q of ['Where is my order?', 'What is your return policy and where is my parcel?', 'Is this saree returnable?']) assert.equal(sakhiQuickReply(q,'English'),undefined);
});
