import test from 'node:test';
import assert from 'node:assert/strict';
import {slotFor,slotsFor,studyStyleHref,styleHref} from '../../lib/pairing';
test('styling carries the exact option and safely encodes product keys',()=>{
  const url=new URL(styleHref('a&b','blue / M'),'https://example.org');
  assert.equal(url.searchParams.get('product'),'a&b');
  assert.equal(url.searchParams.get('variant'),'blue / M');
  assert.equal(studyStyleHref('surkh'),'/style?study=surkh');
});
test('a saree, a kurta and a table receive appropriate pairings',()=>{
  assert.deepEqual(slotsFor('fashion','saree'),['blouse','jewellery','footwear','accessory']);
  assert.ok(!slotsFor('fashion','kurta set').includes('blouse'));
  assert.deepEqual(slotsFor('room','teak table'),['lamp','frame','object','wall','rug']);
  assert.equal(slotFor('brass table lamp'),'lamp');
  assert.ok(slotsFor('room','table lamp').includes('table'));
  assert.ok(!slotsFor('room','table lamp').includes('lamp'));
});

test('the styling board uses photos of the selected colour and offers only available options', async t => {
  const {default:Module}=await import('node:module');
  const prototype=Module.prototype as unknown as {require:(id:string)=>any};
  const original=prototype.require;
  const option=(id:string,color:string,inventory:number,images:string[])=>({id,color,inventory,images,size:null,material:null,sellingPrice:39000});
  const anchor={id:'lamp',slug:'lamp',name:'Ceramic table lamp',category:{slug:'lighting',path:'home/lighting'},
    images:['lamp.jpg'],mrp:49000,sellingPrice:39000,variants:[option('lamp-std','Ivory',2,[])]};
  const table={...anchor,id:'table',name:'Console table',category:{slug:'tables',path:'home/tables'},images:['red.jpg'],
    variants:[option('red','Red',0,['red.jpg']),option('blue','Blue',3,[]),option('green','Green',1,['green.jpg'])]};
  const db={product:{findFirst:async()=>anchor,findMany:async()=>[table]}};
  t.mock.method(prototype,'require',function(this:InstanceType<typeof Module>,id:string) {
    if(id==='@/lib/prisma') return {prisma:db};
    return original.call(this,id);
  });
  const {getPairBoard}=require('../../lib/pairing-catalog');
  const board=await getPairBoard({product:'lamp',variant:'lamp-std'});
  assert.equal(board.anchor.image,'lamp.jpg');
  assert.equal(board.mode,'room');
  assert.deepEqual(board.options.table.map((p:{variant:string;image:string})=>[p.variant,p.image]),[['green','green.jpg']]);
});
