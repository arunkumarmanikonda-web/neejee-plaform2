import test from 'node:test';
import assert from 'node:assert/strict';
import type { Prisma } from '@prisma/client';
import { changeCraftOption } from '../../lib/catalog/craft-option-membership';

function fixture() {
  const rows = ['A','B','C','D','E','F'].map((id,i) => ({id,craft:i === 3 ? 'Banarasi' : i === 2 ? ' chanderi ' : 'Chanderi',craftOptionGroup:null as string|null}));
  const byId = (id:string) => rows.find(p=>p.id===id)!;
  const group = (group:string) => rows.filter(p=>p.craftOptionGroup===group);
  const tx = {
    $executeRaw: async () => 0,
    $queryRaw: async (_sql:TemplateStringsArray,...ids:string[]) => rows.filter(row=>ids.includes(row.id)),
    product:{
      update:async ({where,data}:any)=>Object.assign(byId(where.id),data),
      updateMany:async ({where,data}:any)=>rows.filter(p=>where.id.in.includes(p.id)).forEach(p=>Object.assign(p,data)),
      count:async ({where}:any)=>group(where.craftOptionGroup).length,
      findMany:async ({where,take}:any)=>group(where.craftOptionGroup).slice(0,take),
    },
  } as unknown as Prisma.TransactionClient;
  return {byId, link:(a:string,b:string)=>changeCraftOption(tx,a,b,'link'), unlink:(a:string,b:string)=>changeCraftOption(tx,a,b,'unlink')};
}

test('only selected same-craft pieces join the reciprocal set; retries preserve membership', async()=>{
  const {byId,link,unlink}=fixture();
  await link('A','B'); const group=byId('A').craftOptionGroup;
  assert.ok(group); assert.equal(byId('B').craftOptionGroup,group); assert.equal(byId('C').craftOptionGroup,null);
  await link('B','C'); await link('A','B'); assert.equal(byId('C').craftOptionGroup,group);
  await assert.rejects(link('A','D'),/same saved craft/);
  await link('E','F'); await assert.rejects(link('A','E'),/another set/);
  await unlink('A','E'); assert.ok(byId('E').craftOptionGroup);
  await unlink('B','C'); await unlink('B','C'); assert.equal(byId('C').craftOptionGroup,null);
  await unlink('B','A'); assert.equal(byId('A').craftOptionGroup,null); assert.equal(byId('B').craftOptionGroup,null);
});

const localShop = process.env.NEEJEE_LOCAL_CHECKOUT_TEST_URL;
const localDatabase = process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).hostname === '127.0.0.1';
test('shop and catalogue API expose linked published products with their own approved images', {
  skip:localShop !== 'http://127.0.0.1:3031' || !localDatabase,
}, async()=>{
  const {prisma} = await import('../../lib/prisma');
  const {readCraftEditor,withCraftOptions} = await import('../../lib/catalog/craft-options');
  const prefix = 'craft-'+crypto.randomUUID();
  const category = await prisma.category.create({data:{slug:prefix,name:'Test textiles'},select:{id:true}});
  const add = (suffix:string,status:'DRAFT'|'ACTIVE',price:number) => prisma.product.create({data:{
    slug:prefix+'-'+suffix,sku:prefix+'-'+suffix,name:'Tissue silk '+suffix,craft:'Chanderi',categoryId:category.id,
    material:'Tissue silk',status,sellingPrice:price,mrp:price,catalogueStockVisibility:'SHOW_ALL',
    images:['/api/admin/raw-photos/products/new/source.jpg','/products/'+suffix+'.jpg'],catalogueImageApproved:true,
  },select:{id:true,slug:true,sku:true}});
  try {
    const anchor=await add('copper','ACTIVE',1100000);
    const second=await add('teal','DRAFT',980000);
    await add('unselected','ACTIVE',650000);
    const editor = await readCraftEditor(anchor.id,second.sku);
    assert.deepEqual(editor.candidates.map(p=>p.id),[second.id]);
    await prisma.$transaction(tx=>changeCraftOption(tx,anchor.id,second.id,'link'));
    assert.deepEqual((await withCraftOptions([anchor]))[0].craftOptions,[]);
    await prisma.product.update({where:{id:second.id},data:{status:'ACTIVE'}});
    const linked = (await withCraftOptions([anchor]))[0].craftOptions;
    assert.deepEqual(linked,[{id:second.id,slug:second.slug,name:'Tissue silk teal',image:'/products/teal.jpg'}]);
    const listed=await fetch(localShop+'/api/products?ids='+anchor.id);
    assert.equal(listed.status,200);
    const json=await listed.json();
    assert.deepEqual(json.products.find((p:{id:string})=>p.id===anchor.id).craftOptions,linked);
    const detail=await fetch(localShop+'/products/'+anchor.slug);
    assert.equal(detail.status,200);
    const html=await detail.text();
    assert.ok(html.includes('More in Chanderi') && html.includes('href="/products/'+second.slug+'"'));
    await prisma.$transaction(tx=>changeCraftOption(tx,anchor.id,second.id,'unlink'));
    assert.deepEqual((await withCraftOptions([second]))[0].craftOptions,[]);
  } finally {
    await prisma.product.deleteMany({where:{categoryId:category.id}});
    await prisma.category.delete({where:{id:category.id}});
  }
});
