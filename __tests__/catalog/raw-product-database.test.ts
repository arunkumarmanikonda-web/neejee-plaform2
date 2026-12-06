import {test} from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import {randomUUID} from 'node:crypto';
import {bannerJobId,creationProductId,draftBannerId,intakeJobId,rawBriefSlug} from '../../lib/catalog/creation-intake';
import {notesSlug} from '../../lib/catalog/piece-notes';

const isolated = !!process.env.NEEJEE_LOCAL_CHECKOUT_TEST_URL && /@(localhost|127\.0\.0\.1):/.test(process.env.DATABASE_URL || '');
test('raw intake saves, reopens and reviews a real private record in the disposable shop', {skip:!isolated},async t=>{
  const {prisma}=await import('../../lib/prisma');
  const key=randomUUID(), id=creationProductId('raw-test-editor',key)!;
  const category=await prisma.category.create({data:{name:'Test lamp',slug:'test-lamp-'+key}});
  const photo='https://media.example/products/new/lamp.jpg';
  const mocks:Record<string,unknown>={
    '@/lib/auth':{getSession:async()=>({role:'ADMIN',id:'raw-test-editor'}),requireRole:()=>true},
    '@/lib/storage':{storagePathFromPublicUrl:(url:string)=>url===photo ? 'products/new/lamp.jpg':null},
    '@/lib/ai':{openaiChat:async()=>({ok:true,json:{categorySlug:category.slug,name:'Clay lamp '+key,
      poeticLine:'A glazed ceramic base.',description:'A small clay lamp.',pieceFacts:{finish:'Glazed'}}})},
    '@/lib/ai/creative-images':{runCreativeImages:async(req:any)=>({ok:true,stored:true,data:{images:[{url:'https://media.example/'+req.objectPath}]}})},
  };
  const prototype=Module.prototype as unknown as {require:(id:string)=>any};const original=prototype.require;
  t.mock.method(prototype,'require',function(this:Module,k:string){return Object.hasOwn(mocks,k)?mocks[k]:original.call(this,k);});
  const {POST}=require('../../app/api/admin/products/route');
  const {GET,PATCH}=require('../../app/api/admin/products/[id]/route');
  const {runAiPhotoJob,applyApprovedVariantsToProduct}=require('../../lib/ai-photo-studio/generate');
  const payload={mode:'raw-intake',creationKey:key,categoryId:category.id,images:[photo],notes:'Small glazed clay lamp',includeBanner:true};
  const submit=()=>POST(new Request('https://example.test/api/admin/products',{method:'POST',body:JSON.stringify(payload)}));
  try{
    const res=await submit(); assert.equal(res.status,200,JSON.stringify(await res.clone().json()));
    assert.equal((await (await submit()).json()).product.id,id);
    const ctx={params:Promise.resolve({id})}, req=new Request('https://example.test/product');
    const read=await GET(req,ctx); const {product}=await read.json();
    assert.equal(product.rawIntake.notes,payload.notes);assert.equal(product.status,'DRAFT');
    assert.equal(product.variants.length,1);assert.equal(product.variants[0].inventory,0);
    const invalid=await PATCH(new Request(req,{method:'PATCH',body:JSON.stringify({status:'ACTIVE'})}),ctx);
    assert.equal(invalid.status,400);
    assert.equal((await runAiPhotoJob(intakeJobId(id))).variantCount,2);
    assert.equal((await runAiPhotoJob(bannerJobId(id))).variantCount,1);
    const banner=await prisma.banner.findUniqueOrThrow({where:{id:draftBannerId(id)}});
    assert.ok(banner.image);assert.equal(banner.active,false);
    const variant=await prisma.aiPhotoVariant.findFirstOrThrow({where:{jobId:intakeJobId(id)}});
    await applyApprovedVariantsToProduct(intakeJobId(id),[variant.id],'raw-test-editor');
    const saved=await prisma.product.findUniqueOrThrow({where:{id}});
    assert.deepEqual(saved.images,[variant.url,photo]);assert.equal(saved.status,'DRAFT');
  }finally{
    await prisma.aiPhotoJob.deleteMany({where:{productId:id}});
    await prisma.banner.deleteMany({where:{id:draftBannerId(id)}});
    await prisma.cmsPage.deleteMany({where:{slug:{in:[rawBriefSlug(id),notesSlug(id)]}}});
    await prisma.product.deleteMany({where:{id}});
    await prisma.category.delete({where:{id:category.id}});
  }
});
