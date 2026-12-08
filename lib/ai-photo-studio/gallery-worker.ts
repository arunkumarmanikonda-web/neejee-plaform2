import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { submitStudioTask } from '@/lib/ai';
import { makeStyleImage, openAiStyleAvailable } from '@/lib/ai/openai-image';
import { falKey } from '@/lib/ai/fal-key';
import { buildGallery, type GalleryRecipe, type GallerySpec } from './gallery-plan';
import { buildFullPrompt, catalogueShade } from './preserve-prompts';
import { PHOTO_STUDIO_MODEL } from './model';
import {providerPhoto,saveStudioPreview} from '@/lib/catalog/raw-photo-storage';
import { storeStudioImage } from './store-image';
import { productPhotoCorrection } from './product-correction';
import { STRATEGIES } from './category-strategies';
import { planCorrectionShots } from './correction-proof';
import { reviewGallery } from './gallery-review';

type Shot = Awaited<ReturnType<typeof prisma.catalogueGalleryShot.findMany>>[number];
const leaseMs=6*60_000;
const expired=()=>new Date(Date.now()-leaseMs);
const message=(e:unknown)=>e instanceof Error?e.message.slice(0,200):'Provider unavailable';
const queueBase='https://queue.fal.run';

async function queueRead(value:string, key:string) {
  const url=new URL(value);
  if (url.origin!==queueBase || url.username || url.password) throw Error('Invalid image queue URL');
  return fetch(url,{cache:'no-store',redirect:'error',headers:{Authorization:'Key '+key},signal:AbortSignal.timeout(15000)});
}
async function saveShot(shot:Shot,recipe:GalleryRecipe,url:string) {
  await prisma.$transaction(async tx=>{
    await tx.aiPhotoVariant.upsert({where:{id:shot.id},create:{id:shot.id,jobId:shot.jobId,url,sceneType:recipe.sceneType,sceneNote:recipe.label,decision:'PENDING'},update:{}});
    await tx.catalogueGalleryShot.update({where:{id:shot.id},data:{state:'READY',error:null}});
  });
}

async function advanceShot(shot:Shot, spec:GallerySpec, prompt:string, folder:string) {
  const recipe=shot.recipe as unknown as GalleryRecipe;
  const path=folder+'/'+shot.id+'.jpg';
  if (shot.state==='NEW') {
    if (shot.attempts>0 && Date.now()-shot.updatedAt.getTime()<30000) return;
    let refs:string[];
    try { refs=await Promise.all(recipe.refs.map(providerPhoto)); }
    catch { return; } // Still unsubmitted; a later tick can prepare private links.
    const claimed=await prisma.catalogueGalleryShot.updateMany({where:{id:shot.id,state:'NEW',attempts:shot.attempts},data:{state:'SUBMITTING',attempts:{increment:1},error:null}});
    if (!claimed.count) return;
    const submitted=await submitStudioTask(PHOTO_STUDIO_MODEL,{
      prompt,image_urls:refs,num_images:1,aspect_ratio:recipe.aspect,output_format:'jpeg',resolution:'2K',
    });
    if (submitted.ok && submitted.requestId) {
      const root=queueBase+'/'+PHOTO_STUDIO_MODEL.split('/').slice(0,2).join('/')+'/requests/'+encodeURIComponent(submitted.requestId);
      await prisma.catalogueGalleryShot.update({where:{id:shot.id},data:{state:'SUBMITTED',requestId:submitted.requestId,
        statusUrl:submitted.statusUrl||root+'/status',responseUrl:submitted.responseUrl||root}});
    } else if (submitted.credentialRejected && !spec.falOnly && openAiStyleAvailable()) {
      try {
        const bytes=await makeStyleImage(prompt,refs,recipe.aspect);
        await saveShot(shot,recipe,await saveStudioPreview(path,bytes));
      } catch(e) {
        await prisma.catalogueGalleryShot.update({where:{id:shot.id},data:{state:'FAILED',error:message(e)}});
      }
    } else {
      const retry=!spec.correction && submitted.providerStatus===429 && shot.attempts<2;
      await prisma.catalogueGalleryShot.update({where:{id:shot.id},data:{state:retry?'NEW':submitted.providerStatus===undefined?'UNCERTAIN':'FAILED',
        error:retry?'Provider busy. Waiting to retry.':submitted.providerStatus===undefined?'Submission could not be confirmed.':'Provider declined the request ('+submitted.providerStatus+').'}});
    }
    return;
  }
  if (shot.state!=='SUBMITTED'||!shot.statusUrl||!shot.responseUrl) return;
  const claim=await prisma.catalogueGalleryShot.updateMany({where:{id:shot.id,state:'SUBMITTED'},data:{state:'READING'}});
  if (!claim.count) return;
  try {
    const key=falKey();
    if (!key) throw Error('Image service connection unavailable');
    const status=await queueRead(shot.statusUrl,key);
    if (!status.ok) throw Error('Status check '+status.status);
    const state=await status.json();
    if (['FAILED','CANCELED','CANCELLED'].includes(state.status)) {
      await prisma.catalogueGalleryShot.update({where:{id:shot.id},data:{state:'FAILED',error:'Provider could not render this view.'}});
      return;
    }
    if (state.status==='COMPLETED') {
      const result=await queueRead(state.response_url||shot.responseUrl,key);
      if (result.status===422) {
        await prisma.catalogueGalleryShot.update({where:{id:shot.id},data:{state:'FAILED',error:'Provider could not render this reference.'}});
        return;
      }
      if (!result.ok) throw Error('Result retrieval '+result.status);
      const image=(await result.json()).images?.[0]?.url;
      if (!image) throw Error('No finished image available');
      await saveShot(shot,recipe,await storeStudioImage(image,path,true));return;
    }
    await prisma.catalogueGalleryShot.update({where:{id:shot.id},data:{state:'SUBMITTED',error:null}});
  } catch(e) {
    await prisma.catalogueGalleryShot.updateMany({where:{id:shot.id,state:'READING'},data:{state:'SUBMITTED',error:message(e)}});
  }
}

export async function advanceGallery(id:string) {
  const job=await prisma.aiPhotoJob.findUniqueOrThrow({where:{id},include:{product:{select:{name:true,craft:true,variants:{select:{color:true}}}},variant:{select:{color:true,material:true,size:true}}}});
  const shade=catalogueShade(job.variant?.color,job.product?.variants);
  const spec=job.gallerySpec as unknown as GallerySpec;
  const result=(n:number,failed:number)=>({ok:n>0,variantCount:n,failedCount:failed});
  if (!['QUEUED','RUNNING'].includes(job.status)) return result(await prisma.aiPhotoVariant.count({where:{jobId:id}}),0);
  if (job.status==='QUEUED') {
    const votes=await prisma.aiPhotoVariant.findMany({where:{job:{strategy:job.strategy},decision:{in:['APPROVED','REJECTED']}},orderBy:{decidedAt:'desc'},take:80,
      select:{sceneNote:true,decision:true,job:{select:{stylePreset:true}}}});
    const recipes=buildGallery(spec,job.strategy,job.sourceImageUrls,spec.correction?.targetCount??job.variantCount,votes.map(v=>({...v,look:v.job.stylePreset||undefined})));
    const scale=STRATEGIES[job.strategy].scaleShot;
    if (spec.correction && job.addScaleShot && scale && recipes.length>1) {
      const last=recipes[recipes.length-1];
      recipes[recipes.length-1]={...last,label:scale.sceneNote,sceneType:scale.sceneType,aspect:scale.aspectRatio,composition:last.composition+' '+scale.composition};
    }
    if (spec.correction && recipes[0] && spec.family==='saree') {
      recipes[0].composition += ' Show the lengthwise body edge and the free pallu end separately in the same well-lit frame so the editor can compare them.';
    }
    await prisma.$transaction(async tx=>{
      const claim=await tx.aiPhotoJob.updateMany({where:{id,status:'QUEUED'},data:{status:'RUNNING',startedAt:new Date(),stylePreset:spec.correction?job.stylePreset:recipes[0]?.look,errorMessage:null}});
      if (claim.count) await tx.catalogueGalleryShot.createMany({data:planCorrectionShots(id,recipes,!!spec.correction)});
    });
  }
  await prisma.catalogueGalleryShot.updateMany({where:{jobId:id,state:'READING',updatedAt:{lt:expired()}},data:{state:'SUBMITTED'}});
  await prisma.catalogueGalleryShot.updateMany({where:{jobId:id,state:'SUBMITTING',updatedAt:{lt:expired()}},data:{state:'UNCERTAIN',error:'Submission interrupted before its receipt was saved.'}});
  const shots=await prisma.catalogueGalleryShot.findMany({where:{jobId:id,state:{in:['NEW','SUBMITTED']}},orderBy:{position:'asc'}});
  const folder=job.productId?'products/'+job.productId+'/creatives':'catalogue-photography';
  const pieceNote=await productPhotoCorrection(job.productId);
  const correction=[job.regenerationFeedback,pieceNote].filter(Boolean).join('\n');
  await Promise.all(shots.map(async shot=>{
    const recipe=shot.recipe as unknown as GalleryRecipe;
    const prompt=buildFullPrompt({catalogueShade:shade,composition:recipe.composition,productName:job.product?.name,craft:job.product?.craft,
      strategyKey:job.strategy,modelArchetype:job.modelArchetype,stylePreset:spec.correction?job.stylePreset:'editorial',
      regenerationFeedback:correction});
    if (spec.correction && shot.position===0 && shot.state==='NEW') {
      await prisma.aiPhotoJob.update({where:{id},data:{imagePrompt:prompt}});
    }
    return advanceShot(shot,spec,prompt,folder);
  }));
  const states=await prisma.catalogueGalleryShot.findMany({where:{jobId:id,state:{not:'HELD'}},orderBy:{position:'asc'}});
  const ready=states.filter(s=>s.state==='READY');
  const failed=states.filter(s=>s.state==='FAILED'||s.state==='UNCERTAIN');
  if (!states.length || ready.length+failed.length!==states.length) {
    await prisma.aiPhotoJob.updateMany({where:{id,status:'RUNNING',galleryReview:{equals:Prisma.DbNull}},data:{updatedAt:new Date()}});
    return result(ready.length,failed.length);
  }
  const claimed=await prisma.aiPhotoJob.updateMany({where:{id,status:'RUNNING',variantCount:job.variantCount,galleryReview:{equals:Prisma.DbNull}},data:{galleryReview:{status:'checking',cover:null,items:[]}}});
  if (claimed.count) {
    const variants=await prisma.aiPhotoVariant.findMany({where:{jobId:id}});
    const candidates=ready.flatMap(s=>{const v=variants.find(v=>v.id===s.id);return v?[{id:v.id,url:v.url,label:v.sceneNote||'',sceneType:v.sceneType}]:[];});
    const refs=[...new Set([job.sourceImageUrls[0],...spec.features.map(f=>f.url),...job.sourceImageUrls])].filter(Boolean);
    const proof=spec.correction && !spec.correction.approvedProof;
    const review=proof ? {status:'manual',cover:null,items:[]} : candidates.length?await reviewGallery(refs,candidates,shade,spec.features,correction):{status:'unavailable',cover:null,items:[]};
    await prisma.aiPhotoJob.update({where:{id},data:{galleryReview:review,status:failed.length?'FAILED':'COMPLETED',completedAt:new Date(),
      errorMessage:failed.length?ready.length+' of '+states.length+' views saved. '+(failed[0]?.error||'Review missing views.') :null}});
  } else if (job.galleryReview && job.updatedAt < expired()) {
    await prisma.aiPhotoJob.updateMany({where:{id,status:'RUNNING',updatedAt:job.updatedAt},data:{status:failed.length?'FAILED':'COMPLETED',completedAt:new Date(),
      galleryReview:{status:'unavailable',items:[],cover:null}}});
  }
  return result(ready.length,failed.length);
}
