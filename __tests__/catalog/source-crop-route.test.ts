import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import sharp from 'sharp';

test('a source crop is private, traceable, repeatable and does not order or publish any photo',async t=>{
  const raw='/api/admin/raw-photos/products/new/original.jpg';
  const source=await sharp({create:{width:48,height:36,channels:3,background:'#bbaa86'}}).jpeg().toBuffer();
  const job={id:'j',productId:'p',status:'COMPLETED',sourceImageUrls:[raw],gallerySpec:{family:'saree',correction:{targetCount:8}}};
  let signedIn=true, saves=0, provenance=0;
  const variants=new Map<string,any>();
  const aiPhotoVariant={findUnique:async({where}:any)=>variants.get(where.id),upsert:async({create}:any)=>{
    variants.set(create.id,create);return create;
  }};
  const tx={aiPhotoVariant,$executeRaw:async(_:TemplateStringsArray,id:string,metadata:string,jobId:string)=>{
    assert.match(id,/^source-crop-/);assert.equal(JSON.parse(metadata).source,raw);assert.equal(jobId,'j');provenance++;return 1;
  }};
  const mocks:Record<string,unknown>={
    '@/lib/auth':{getSession:async()=>signedIn?{role:'ADMIN'}:null},
    '@/lib/prisma':{prisma:{aiPhotoJob:{findUnique:async()=>job},aiPhotoVariant,$transaction:async(fn:Function)=>fn(tx)}},
    '@/lib/catalog/draft-photo-input':{readCataloguePhotoBytes:async(url:string)=>{assert.equal(url,raw);return source;}},
    '@/lib/catalog/raw-photo-storage':{saveStudioPreview:async(path:string)=>{assert.match(path,/^products\/p\/creatives\//);saves++;return '/api/admin/raw-photos/'+path;}},
  };
  const proto=Module.prototype as unknown as {require:(id:string)=>any};
  const existing=proto.require;
  t.mock.method(proto,'require',function(this:Module,id:string){return Object.hasOwn(mocks,id)?mocks[id]:existing.call(this,id);});
  const {POST}=require('../../app/api/admin/ai-photo-studio/jobs/[id]/source-crop/route');
  const box={left:1000,top:1000,width:5000,height:5000};
  const request=(url:string)=>POST(new Request('https://example.test',{method:'POST',body:JSON.stringify({source:url,box})}),{params:Promise.resolve({id:'j'})});
  signedIn=false;
  assert.equal((await request(raw)).status,401);signedIn=true;
  assert.equal((await request('https://elsewhere.example/image.jpg')).status,400);
  const a=await (await request(raw)).json(), b=await (await request(raw)).json();
  assert.equal(a.ok,true);assert.equal(a.variantId,b.variantId);assert.equal(a.decision,'PENDING');
  assert.equal(saves,1);assert.equal(provenance,1);
});
