import test from 'node:test';
import assert from 'node:assert/strict';
import { sakhiQuickReply } from '../../lib/sakhi-quick-reply';
import { stylingConsultation } from '../../lib/sakhi-styling-chat';
import { chatLanguage } from '../../lib/sakhi-language';
import { readSakhiAnswer, responseLines, sakhiStreamType } from '../../lib/sakhi-stream';

test('personal greetings are instant; compound, private and product questions remain intact',()=>{
  for (const q of ['hi sakhi','Hello, Sakhi! 👋','hey baby','Sakhi, hi!']) {
    assert.equal(sakhiQuickReply(q,'English','Arun Kumar')?.text,'Hi Arun! How’s your day going?');
  }
  for (const q of ['Hi Sakhi, where is my order?', 'hi, my parcel is delayed','how much does it cost?']) {
    assert.equal(sakhiQuickReply(q,'English'),undefined);
  }
  assert.equal(sakhiQuickReply('Help me style a saree','English',null,'',true),undefined);
  assert.match(sakhiQuickReply('how are you','Hinglish')!.text,/gupshup/i);
  assert.match(sakhiQuickReply('नमस्ते सखी','Hindi')!.text,/नमस्ते/);
});

test('a wedding conversation remembers the wearer and their mood, then hands new constraints to the stylist',()=>{
  const start='mujhe yaar shaadi mein jaana hai dont to what to pick';
  const next='yar for me. i want to look like a diva. cousins mein sabse sundar mujhe dikhna. mera ek crush woh bhi hoga shaadi mein. samaj rahi ho na';
  const first=stylingConsultation(start,[],'Hinglish')!;
  assert.equal(first.instant,true);assert.match(first.reply.text,/Chanderi/);assert.doesNotMatch(first.reply.text,/kiske liye|khud ke liye/i);
  const history=[{question:start,answer:first.reply.text}];
  const second=stylingConsultation(next,history,chatLanguage('Auto',next,history))!;
  assert.equal(second.instant,true);assert.deepEqual(second.reply.links,[]);
  assert.match(second.reply.text,/cousins/i);assert.match(second.reply.text,/crush/i);assert.match(second.reply.text,/wine saree/);
  history.push({question:next,answer:second.reply.text});
  const drape=stylingConsultation('Saree kaise style karun?',history,'Hinglish')!;
  assert.equal(drape.instant,true);assert.match(drape.reply.text,/pallu/i);assert.doesNotMatch(drape.reply.text,/occasion batao/i);
  assert.equal(stylingConsultation('Not a saree, I prefer a black jumpsuit.',history,'English')?.instant,false);
  assert.equal(stylingConsultation('What is the price of this saree?',history,'English'),undefined);
  assert.equal(stylingConsultation('Where is my order?',history,'English'),undefined);
  assert.equal(stylingConsultation(next,history,'English',true),undefined);
});

test('partial words render before completion, multilingual split bytes are decoded and interruption is retryable',async()=>{
  const bytes=new TextEncoder().encode('{"delta":"हाँ"}\r\n{"answer":{"text":"हाँ, बोलिए!","links":[]}}\n');
  const body=new ReadableStream<Uint8Array>({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close();}});
  const drafts:string[]=[];
  const result=await readSakhiAnswer(new Response(body,{headers:{'Content-Type':sakhiStreamType}}),s=>drafts.push(s));
  assert.deepEqual(drafts,['हाँ']);assert.equal(result.text,'हाँ, बोलिए!');
  await assert.rejects(readSakhiAnswer(new Response('{"delta":"Hello"}\n',{headers:{'Content-Type':sakhiStreamType}}),()=>{}),/interrupted/);
  const lines:string[]=[];for await(const line of responseLines(new Response('data: x\r\n\r\ndata: [DONE]').body!))lines.push(line);
  assert.deepEqual(lines,['data: x','','data: [DONE]']);
});
