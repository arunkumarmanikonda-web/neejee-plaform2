import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { getSession, requireRole } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { intakeJobId, bannerJobId } from '@/lib/catalog/creation-intake';
import { runAiPhotoJob } from '@/lib/ai-photo-studio/generate';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;
type Context = {params: Promise<{id: string}>};

async function requestJob(productId: string, request: Request) {
  const user = await getSession();
  if (!user || !requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'CONTENT_EDITOR', 'MARKETING_MANAGER', 'MARKETING_OPERATOR'])) {
    return {error: NextResponse.json({error:'Staff access required.'},{status:user ? 403 : 401})};
  }
  const job = await prisma.aiPhotoJob.findUnique({
    where:{id:new URL(request.url).searchParams.get('asset')==='banner' ? bannerJobId(productId) : intakeJobId(productId)},
    select:{id:true, productId:true, status:true, updatedAt:true, variantCount:true, gallerySpec:true, galleryReview:true, errorMessage:true, variants:{select:{id:true,url:true,sceneNote:true,decision:true},orderBy:{createdAt:'asc'}}},
  });
  return {user,job:job?.productId === productId ? job : null,canReview:['SUPER_ADMIN','ADMIN'].includes(user.role)};
}
export async function GET(request: Request, props: Context) {
  const params = await props.params;
  const result = await requestJob(params.id, request);
  if (result.error) return result.error;
  return NextResponse.json({job:result.job,canReview:result.canReview});
}
export async function POST(request: Request, props: Context) {
  const params = await props.params;
  const result = await requestJob(params.id, request);
  if (result.error) return result.error;
  const job = result.job;
  if (!job) return NextResponse.json({error:'No intake job for this product.'},{status:404});
  const body=await request.json().catch(()=>null);
  if (body?.publishWhenReady===true || body?.retry===true) {
    const correction=await prisma.aiPhotoJob.findFirst({where:{productId:params.id,variantId:null,id:{startsWith:'correction-'},
      gallerySpec:{path:['family'],equals:'saree'}},select:{id:true}});
    if (correction && job.id===intakeJobId(params.id)) return NextResponse.json({error:'This saree has a fabric correction. Open Photo Studio to review its views individually.'},{status:409});
  }
  if (body?.publishWhenReady===true) {
    if (!result.canReview) return NextResponse.json({error:'Administrator access required.'},{status:403});
    const product=await prisma.product.findUniqueOrThrow({where:{id:params.id},select:{images:true,cataloguePreferredImage:true,status:true,takedownAt:true,catalogueImageApproved:true}});
    if (job.id!==intakeJobId(params.id) || !job.gallerySpec || product.status!=='ACTIVE' || product.takedownAt || !product.catalogueImageApproved)
      return NextResponse.json({error:'An active listing with an approved gallery is required.'},{status:409});
    const updated=await prisma.aiPhotoJob.updateMany({where:{id:job.id,updatedAt:job.updatedAt},data:{gallerySpec:{
      ...job.gallerySpec as Prisma.InputJsonObject,publication:{status:'requested',actor:result.user.id,images:product.images,cover:product.cataloguePreferredImage},
    }}});
    return NextResponse.json({queued:updated.count===1},{status:updated.count?200:409});
  }
  const retry = body?.retry === true;
  if (retry && job.status==='FAILED' && job.gallerySpec) {
    await prisma.$transaction(async tx=>{
      const claim=await tx.aiPhotoJob.updateMany({where:{id:job.id,status:'FAILED',updatedAt:job.updatedAt},data:{status:'RUNNING',galleryReview:Prisma.DbNull,completedAt:null,errorMessage:null}});
      if (claim.count) await tx.catalogueGalleryShot.updateMany({where:{jobId:job.id,state:{in:['FAILED','UNCERTAIN']}},data:{state:'NEW',attempts:0,error:null}});
    });
  } else if (retry && job.status === 'FAILED' && !job.variants.length) {
    await prisma.aiPhotoJob.updateMany({where:{id:job.id,status:'FAILED',updatedAt:job.updatedAt},
      data:{status:'QUEUED',startedAt:null,completedAt:null,errorMessage:null}});
  }
  await runAiPhotoJob(job.id);
  return GET(request,props);
}
