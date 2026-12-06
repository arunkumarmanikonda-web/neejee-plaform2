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
  const category=await prisma.category.create({data:{name:'Test lamp',slug:'test-lamp-'+key,path:'home/test-lamp-'+key}});
  const photo='https://media.example/products/new/lamp.jpg';
  let providerCalls=0, unavailable=false, submitted=0, reviews=0;
  const reads=new Map<string,number>();
  t.mock.method(globalThis,'fetch',async (input:URL|string|Request)=>{
    const url=String(input);
    assert.match(url,/^https:\/\/queue\.fal\.run\//);
    reads.set(url,(reads.get(url)||0)+1);
    if (url.endsWith('/status')) return Response.json({status:'COMPLETED'});
    return Response.json({images:[{url:'https://fal.media/mock.jpg'}]});
  });
  const mocks:Record<string,unknown>={
    '@/lib/auth':{getSession:async()=>({role:'ADMIN',id:'raw-test-editor'}),requireRole:()=>true},
    '@/lib/catalog/draft-photo-input':{draftPhotoInputs:async(urls:string[])=>urls.map(()=>'data:image/jpeg;base64,dGVzdA==')},
    '@/lib/storage':{storagePathFromPublicUrl:(url:string)=>url===photo ? 'products/new/lamp.jpg':null},
    'next/cache':{revalidatePath:()=>{}},
    '@/lib/ai/fal-key':{falKey:()=>'local-test'},
    './store-image':{storeStudioImage:async (_url:string,path:string)=>'https://media.example/'+path},
    './gallery-review':{reviewGallery:async (_sources:string[],options:any[])=>{reviews++;return {status:'complete',cover:options[0].id,items:options.map(o=>({id:o.id,verdict:'recommend',reason:'Matches source'}))};}},
    '@/lib/ai':{submitStudioTask:async()=>{const n=++submitted;return {ok:true,requestId:String(n),statusUrl:'https://queue.fal.run/test/'+n+'/status',responseUrl:'https://queue.fal.run/test/'+n};},openaiChat:async()=>{
      providerCalls++;
      if (unavailable) return {ok:false,errorCode:'timeout'};
      return {ok:true,json:{categorySlug:category.slug,name:'Clay lamp '+key,
      poeticLine:'A glazed ceramic base.',description:'A small clay lamp.',pieceFacts:{finish:'Glazed'}}};}},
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
    unavailable=true;
    const res=await submit(); assert.equal(res.status,200,JSON.stringify(await res.clone().json()));
    assert.equal((await (await submit()).json()).product.id,id);
    const ctx={params:Promise.resolve({id})}, req=new Request('https://example.test/product');
    const read=await GET(req,ctx); const {product}=await read.json();
    assert.deepEqual(product.images,[]);assert.deepEqual(product.rawIntake.originals,[photo]);assert.equal(product.rawIntake.notes,payload.notes);assert.equal(product.status,'DRAFT');
    assert.equal(product.rawIntake.copySource,'notes');
    const {queueRawCopy,runRawCopy}=require('../../lib/catalog/retry-raw-copy');
    unavailable=false;
    assert.equal(await queueRawCopy(id),true);
    await Promise.all([runRawCopy(id),runRawCopy(id)]);
    const after=await (await GET(req,ctx)).json();
    assert.equal(after.product.rawIntake.copySource,'ai');
    assert.equal(after.product.rawIntake.copyAttempt,'complete');
    assert.equal(after.product.name,'Clay lamp '+key);
    assert.equal(after.product.sellingPrice,0);
    assert.equal(providerCalls,2);
    assert.equal(await queueRawCopy(id),false);
    assert.equal(product.variants.length,1);assert.equal(product.variants[0].inventory,0);
    const invalid=await PATCH(new Request(req,{method:'PATCH',body:JSON.stringify({status:'ACTIVE'})}),ctx);
    assert.equal(invalid.status,400);
    const noPhoto=await PATCH(new Request(req,{method:'PATCH',body:JSON.stringify({mrp:150000,sellingPrice:120000,status:'ACTIVE'})}),ctx);
    assert.equal(noPhoto.status,422);
    await Promise.all([runAiPhotoJob(intakeJobId(id)),runAiPhotoJob(intakeJobId(id))]);
    await runAiPhotoJob(intakeJobId(id));
    assert.equal((await runAiPhotoJob(intakeJobId(id))).variantCount,4);
    assert.equal(submitted,4);
    assert.equal(reviews,1);
    assert.equal((await runAiPhotoJob(bannerJobId(id))).variantCount,1);
    const banner=await prisma.banner.findUniqueOrThrow({where:{id:draftBannerId(id)}});
    assert.ok(banner.image);assert.equal(banner.active,false);
    const variant=await prisma.aiPhotoVariant.findFirstOrThrow({where:{jobId:intakeJobId(id)}});
    await applyApprovedVariantsToProduct(intakeJobId(id),[variant.id],'raw-test-editor');
    const saved=await prisma.product.findUniqueOrThrow({where:{id}});
    assert.deepEqual(saved.images,[variant.url]);assert.equal(saved.status,'DRAFT');
    const {GET:publicRead}=require('../../app/api/products/[slug]/route');
    const publicCtx={params:Promise.resolve({slug:saved.slug})};
    assert.equal((await publicRead(req,publicCtx)).status,404);
    const publish=await PATCH(new Request(req,{method:'PATCH',body:JSON.stringify({publishReviewed:true,reviewedAt:saved.updatedAt,mrp:150000,sellingPrice:120000,status:'ACTIVE',approvedPhotoIds:[variant.id]})}),ctx);
    assert.equal(publish.status,200,JSON.stringify(await publish.clone().json()));
    const live=await (await publicRead(req,publicCtx)).json();
    assert.equal(live.product.slug,saved.slug);
    assert.equal(live.product.inStock,false);
    assert.equal(live.product.galleryLabels[variant.url],variant.sceneNote);
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id}})).catalogueStockVisibility,'HIDE_STOCK');
    const {getEdit}=require('../../lib/shop-edits');
    const {readEdit,editListingWhere}=require('../../lib/shop-edit-catalog');
    const department=getEdit('home');
    const listing=await readEdit(department,1,'','featured',saved.name);
    const tile=listing.pieces.find((piece:{id:string})=>piece.id===id);
    assert.equal(tile.inventory,0);
    assert.equal(tile.cover,variant.url);
    await prisma.product.update({where:{id},data:{catalogueImageApproved:false}});
    const withoutPhoto=await readEdit(department,1,'','featured',saved.name);
    assert.equal(withoutPhoto.pieces.find((piece:{id:string})=>piece.id===id).cover,null);
    await prisma.product.update({where:{id},data:{catalogueStockVisibility:'IN_STOCK_ONLY'}});
    assert.equal(await prisma.product.count({where:{AND:[editListingWhere(department),{id}]}}),0);

  }finally{
    await prisma.aiPhotoJob.deleteMany({where:{productId:id}});
    await prisma.banner.deleteMany({where:{id:draftBannerId(id)}});
    await prisma.cmsPage.deleteMany({where:{slug:{in:[rawBriefSlug(id),notesSlug(id)]}}});
    await prisma.product.deleteMany({where:{id}});
    await prisma.category.delete({where:{id:category.id}});
  }
});
