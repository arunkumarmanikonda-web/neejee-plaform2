import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {cropOriginal,validCropBox} from '../../lib/ai-photo-studio/source-crop';

test('the fabric detail copies the chosen source region, including on a rotated phone photo',async()=>{
  // Plain blue body, gold at the terminal end. Orientation 6 moves the gold to the bottom.
  const row=Buffer.alloc(40*20*3);
  for (let y=0;y<20;y++) for (let x=0;x<40;x++) {
    const colour=x<20?[20,40,120]:[195,145,32];
    row.set(colour,3*(y*40+x));
  }
  const source=await sharp(row,{raw:{width:40,height:20,channels:3}}).withMetadata({orientation:6}).jpeg({quality:100,chromaSubsampling:'4:4:4'}).toBuffer();
  const before=Buffer.from(source);
  for (const [top,expected] of [[0,[20,40,120]],[6000,[195,145,32]]] as const) {
    const image=await cropOriginal(source,{left:1000,top,width:8000,height:4000});
    const {data,info}=await sharp(image).raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height],[16,16]);
    for(let i=0;i<data.length;i++) assert.ok(Math.abs(data[i]-expected[i%3])<6);
  }
  assert.deepEqual(source,before);
});
test('full frames, fractional coordinates and off-image selections are refused',()=>{
  assert.equal(validCropBox({left:0,top:0,width:10000,height:10000}),false);
  assert.equal(validCropBox({left:-1,top:0,width:9000,height:9000}),false);
  assert.equal(validCropBox({left:1000,top:0,width:9900,height:1000}),false);
  assert.equal(validCropBox({left:0.2,top:0,width:1,height:5}),false);
  assert.equal(validCropBox({left:2000,top:300,width:6000,height:8000}),true);
});
