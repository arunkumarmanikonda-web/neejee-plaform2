import test from 'node:test';
import assert from 'node:assert/strict';
import { sakhiQuickReply } from '../../lib/sakhi-quick-reply';
import { shopHelp } from '../../lib/sakhi-help';

test('Sakhi answers complete shipping and return-policy questions immediately and routes personal questions separately',()=>{
  for(const q of ['What are your shipping charges?', 'What is your return policy?', 'Is cash on delivery available?']) assert.deepEqual(sakhiQuickReply(q,'English'),shopHelp(q));
  for(const q of ['Where is my order?', 'What is your return policy and where is my parcel?', 'Is this saree returnable?']) assert.equal(sakhiQuickReply(q,'English'),undefined);
});

test('Sakhi streams catalogue prose across split JSON escapes without exposing metadata',async()=>{
  const {streamCatalogueText}=await import('../../lib/sakhi-stream');
  let text='';
  const feed=streamCatalogueText(part=>{text+=part;});
  feed('{"text":"Try the ');
  assert.equal(text,'Try the ');
  feed('gold \\u0');feed('938ाड़ी with a \\"pink');feed('\\" border.", "sources":[1]}');
  assert.equal(text,'Try the gold साड़ी with a "pink" border.');
  let invalid='';
  const restricted=streamCatalogueText(part=>{invalid+=part;});
  restricted('{"text":"Read ');restricted('https://example.com and more.", "sources":[]}');
  assert.equal(invalid,'Read ');
});
