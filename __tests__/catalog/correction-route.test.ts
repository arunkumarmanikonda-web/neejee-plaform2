import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

test('older full-batch requests get a single proof; repeats and repeated approvals reuse the job and held shots',async t=>{
  const original={id:'old',productId:'p',variantId:null,product:{name:'Cotton Chanderi Saree'},categorySlug:'sarees',
    strategy:'SAREE_ON_MODEL',variantCount:8,modelArchetype:'mixed',stylePreset:'editorial',sourceImageUrls:['body','pallu'],addScaleShot:false,
    gallerySpec:{version:1,family:'saree',features:[{url:'pallu',label:'Other detail',note:'Tassels at the pallu'}],
      direction:{look:'studio',alternate:'interior',detail:[]}}};
  let saved:any=null, held=7, releases=0, advances=0;
  const aiPhotoJob={findUnique:async({where}:any)=>where.id==='old'?original:saved,
    createMany:async({data,skipDuplicates}:any)=>{
      assert.equal(skipDuplicates,true);
      if (saved) {assert.equal(saved.id,data[0].id);return {count:0};}
      saved={...data[0]};return {count:1};
    },
    updateMany:async({data}:any)=>{Object.assign(saved,data);return {count:1};}};
  const tx={aiPhotoJob,aiPhotoVariant:{findFirst:async()=>({id:saved.id+'-view-1'})},
    catalogueGalleryShot:{count:async()=>held,updateMany:async()=>{held=0;releases++;}}};
  const mocks:Record<string,unknown>={'@/lib/auth':{getSession:async()=>({id:'a',role:'ADMIN'})},
    '@/lib/prisma':{prisma:{aiPhotoJob,$transaction:async(fn:Function)=>fn(tx)}},
    '@/lib/ai-photo-studio/gallery-worker':{advanceGallery:async()=>{advances++;}}};
  const proto=Module.prototype as unknown as {require:(id:string)=>any};
  const existing=proto.require;
  t.mock.method(proto,'require',function(this:Module,id:string){return Object.hasOwn(mocks,id)?mocks[id]:existing.call(this,id);});
  const {POST}=require('../../app/api/admin/ai-photo-studio/jobs/[id]/regenerate/route');
  const call=(id:string,body:unknown)=>POST(new Request('https://example.test',{method:'POST',body:JSON.stringify(body)}),{params:Promise.resolve({id})});
  const payload={feedback:'Keep both long edges plain',variantCount:8};
  await Promise.all([call('old',payload),call('old',payload)]);
  assert.equal(advances,1);assert.equal(saved.variantCount,1);assert.equal(saved.gallerySpec.correction.targetCount,8);
  assert.deepEqual(saved.gallerySpec.features,original.gallerySpec.features);
  assert.equal((await call('old',{...payload,sourceImageUrls:['https://invalid.example/unrelated.jpg']})).status,400);
  const approve={action:'approveProof',proofId:saved.id+'-view-1',remaining:7};
  assert.equal((await call(saved.id,approve)).status,409);
  saved.status='COMPLETED';
  assert.equal((await call(saved.id,{...approve,remaining:8})).status,409);
  assert.equal((await call(saved.id,{...approve,proofId:'wrong'})).status,409);
  saved.galleryReview={status:'manual',items:[{id:approve.proofId,verdict:'check'}]};
  assert.equal((await call(saved.id,approve)).status,409);assert.equal(releases,0);
  saved.galleryReview=null;
  assert.equal((await call(saved.id,approve)).status,409);
  assert.equal(advances,1);
  assert.equal(held,7);
  assert.equal(releases,0);
  // Other categories retain their existing proof-release behavior.
  saved.gallerySpec={...saved.gallerySpec,family:'suit'};
  assert.equal((await call(saved.id,approve)).status,200);
  assert.equal((await call(saved.id,approve)).status,200);
  assert.equal(releases,1);assert.equal(saved.variantCount,8);assert.equal(held,0);
  const firstId=saved.id;
  saved=null;
  const retake='/api/admin/raw-photos/ai-photo-studio/raw/new-neejee-shot-saree-pallu.jpg';
  assert.equal((await call('old',{...payload,sourceImageUrls:['body',retake]})).status,200);
  assert.notEqual(saved.id,firstId);assert.deepEqual(saved.sourceImageUrls,['body',retake]);
  assert.deepEqual(saved.gallerySpec.features,[]);assert.equal(saved.variantCount,1);
});
