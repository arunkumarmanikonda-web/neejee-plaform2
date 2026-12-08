import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { advanceGallery } from '@/lib/ai-photo-studio/gallery-worker';
import {rawPhotoPath} from '@/lib/catalog/raw-photo-reference';
import type {GalleryReview} from '@/lib/ai-photo-studio/gallery-review';
import { correctionJobId } from '@/lib/ai-photo-studio/correction-proof';
import { galleryFamily, gallerySize, maxIntakePhotos, readDirection, readFeaturePhotos, type GallerySpec } from '@/lib/ai-photo-studio/gallery-plan';
import { intakeJobId } from '@/lib/catalog/creation-intake';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;
const conflict=(error:string)=>NextResponse.json({error},{status:409});

export async function POST(req:NextRequest, props:{params:Promise<{id:string}>}) {
  const session=await getSession();
  if (!session) return NextResponse.json({error:'Unauthorized'},{status:401});
  if (!['ADMIN','SUPER_ADMIN'].includes(session.role)) return NextResponse.json({error:'Forbidden'},{status:403});
  const {id}=await props.params;
  const body=await req.json().catch(()=>null);
  if (!body) return NextResponse.json({error:'Invalid request.'},{status:400});
  const original=await prisma.aiPhotoJob.findUnique({where:{id},include:{product:{select:{name:true}}}});
  if (!original) return NextResponse.json({error:'Photo job not found.'},{status:404});
  const prior=original.gallerySpec as unknown as GallerySpec|null;

  if (body.action==='advance' || body.action==='approveProof') {
    if (!prior?.correction) return conflict('Choose a correction proof.');
    if (body.action==='approveProof') {
      if (prior.family==='saree') return conflict('This corrected saree needs individual source-photo review. Create one detail from an original in Photo Studio.');
      const proofId=id+'-view-1';
      if (body.proofId!==proofId) return conflict('Review the saved proof before continuing.');
      if (!prior.correction.approvedProof) {
        const review=original.galleryReview as unknown as GalleryReview|null;
        if (review?.items?.some(item=>item.id===proofId && item.verdict==='check')) return conflict('This proof failed its fabric check. The remaining views are on hold.');
        if (original.status!=='COMPLETED') return conflict('The correction proof is not ready.');
        const changed=await prisma.$transaction(async tx=>{
          const proof=await tx.aiPhotoVariant.findFirst({where:{id:proofId,jobId:id,decision:{in:['PENDING','APPROVED']}}});
          const held=await tx.catalogueGalleryShot.count({where:{jobId:id,state:'HELD'}});
          if (!proof || held===0 || body.remaining!==held) return false;
          const claim=await tx.aiPhotoJob.updateMany({where:{id,status:'COMPLETED',updatedAt:original.updatedAt,gallerySpec:{equals:original.gallerySpec as Prisma.InputJsonObject}},
            data:{status:'RUNNING',variantCount:held+1,completedAt:null,galleryReview:Prisma.DbNull,
              gallerySpec:{...prior,correction:{...prior.correction!,approvedProof:proofId}}}});
          if (!claim.count) return false;
          await tx.catalogueGalleryShot.updateMany({where:{jobId:id,state:'HELD'},data:{state:'NEW'}});
          return true;
        });
        if (!changed) return conflict('Reload this proof to see its current status and remaining views.');
      }
    }
    await advanceGallery(id);
    return NextResponse.json({ok:true,jobId:id});
  }

  const feedback=typeof body.feedback==='string'?body.feedback.trim():'';
  if (!feedback || feedback.length>2000 || body.action && body.action!=='proof') {
    return NextResponse.json({error:'Supply a correction of up to 2,000 characters.'},{status:400});
  }
  let sources=original.sourceImageUrls;
  if (body.sourceImageUrls!==undefined) {
    const edited=body.sourceImageUrls;
    if (!Array.isArray(edited) || !edited.length || edited.length>maxIntakePhotos || new Set(edited).size!==edited.length ||
        !edited.every(url=>typeof url==='string' && (sources.includes(url) || !!rawPhotoPath(url)))) {
      return NextResponse.json({error:'Choose saved originals or upload private capture photos.'},{status:400});
    }
    sources=edited;
  }
  if (!sources.length) return conflict('Add original photographs before requesting a proof.');
  let template=prior;
  if (!template && original.productId) {
    const intake=await prisma.aiPhotoJob.findUnique({where:{id:intakeJobId(original.productId)},select:{sourceImageUrls:true,gallerySpec:true}});
    if (intake && JSON.stringify(intake.sourceImageUrls)===JSON.stringify(original.sourceImageUrls)) template=intake.gallerySpec as unknown as GallerySpec|null;
  }
  const family=template?.family ?? galleryFamily([original.categorySlug,original.product?.name,original.strategy].join(' '));
  const targetCount=Math.max(1,Math.min(prior?.correction?.targetCount??original.variantCount, gallerySize(family,4)));
  const spec:GallerySpec={version:1,family,direction:readDirection(template?.direction),
    features:readFeaturePhotos(template?.features,sources),falOnly:true,correction:{targetCount}};
  const jobId=correctionJobId({...original,sourceImageUrls:sources},feedback,original.strategy,spec,original.modelArchetype,original.stylePreset,original.addScaleShot,id);
  const inserted=await prisma.aiPhotoJob.createMany({skipDuplicates:true,data:[{
    id:jobId,productId:original.productId,variantId:original.variantId,categorySlug:original.categorySlug,
    strategy:original.strategy,sourceImageUrls:sources,modelArchetype:original.modelArchetype,
    stylePreset:original.stylePreset,addScaleShot:original.addScaleShot,regenerationFeedback:feedback,
    variantCount:1,gallerySpec:spec,requestedByUserId:session.id,status:'QUEUED',
  }]});
  if (inserted.count) await advanceGallery(jobId);
  return NextResponse.json({ok:true,jobId,reused:inserted.count===0});
}
