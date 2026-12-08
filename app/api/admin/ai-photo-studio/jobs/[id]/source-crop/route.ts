import {createHash} from 'node:crypto';
import {NextResponse} from 'next/server';
import {getSession} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {readCataloguePhotoBytes} from '@/lib/catalog/draft-photo-input';
import {rawPhotoPath,studioPreviewPath} from '@/lib/catalog/raw-photo-reference';
import {saveStudioPreview} from '@/lib/catalog/raw-photo-storage';
import {cropOriginal,validCropBox} from '@/lib/ai-photo-studio/source-crop';
import type {GallerySpec} from '@/lib/ai-photo-studio/gallery-plan';
import {capturedShot} from '@/lib/product-capture/frames';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const fail=(error:string,status:number)=>NextResponse.json({error},{status});

export async function POST(req:Request, props:{params:Promise<{id:string}>}) {
  const user=await getSession();
  if (!user) return fail('Sign in to Photo Studio.',401);
  if (!['ADMIN','SUPER_ADMIN'].includes(user.role)) return fail('Administrator access is required.',403);
  const {id}=await props.params;
  const body=await req.json().catch(()=>null);
  if (typeof body?.source!=='string' || !validCropBox(body.box)) return fail('Select an original and a crop inside it.',400);
  const job=await prisma.aiPhotoJob.findUnique({where:{id}});
  if (!job || !job.productId) return fail('Product photo job unavailable.',404);
  const spec=job.gallerySpec as unknown as GallerySpec|null;
  if (spec?.family!=='saree' || !spec.correction || !['COMPLETED','FAILED'].includes(job.status)) return fail('Open a finished saree correction to prepare a private detail.',409);
  const source:string=body.source;
  if ((!job.sourceImageUrls.includes(source) && !rawPhotoPath(source)) || studioPreviewPath(source)) return fail('Choose an original photograph.',400);
  const {left,top,width,height}=body.box;
  try {
    const bytes=await readCataloguePhotoBytes(source);
    const digest=createHash('sha256').update(JSON.stringify([id,source,left,top,width,height])).update(bytes).digest('hex').slice(0,40);
    const variantId='source-crop-'+digest;
    const prior=await prisma.aiPhotoVariant.findUnique({where:{id:variantId}});
    if (prior) return NextResponse.json({ok:true,variantId,decision:prior.decision});
    const jpeg=await cropOriginal(bytes,{left,top,width,height});
    const url=await saveStudioPreview('products/'+job.productId+'/creatives/'+variantId+'.jpg',jpeg);
    const label=capturedShot(source)?.shot.label??'Fabric';
    const provenance=JSON.stringify({source,box:{left,top,width,height}});
    const view=await prisma.$transaction(async tx=>{
      // Merge by variant ID so concurrent edits keep both original-photo comparisons.
      await tx.$executeRaw`UPDATE "AiPhotoJob" SET "gallerySpec"=jsonb_set("gallerySpec",'{sourceCrops}',
        coalesce("gallerySpec"->'sourceCrops','{}'::jsonb) || jsonb_build_object(${variantId}::text,${provenance}::jsonb)),
        "updatedAt"=now() WHERE id=${id}`;
      return tx.aiPhotoVariant.upsert({where:{id:variantId},update:{},create:{
        id:variantId,jobId:id,url,sceneType:'detail',sceneNote:label+' detail',decision:'PENDING',
      }});
    });
    return NextResponse.json({ok:true,variantId,decision:view.decision});
  } catch {
    return fail('The detail could not be saved. Check the source and crop, then try again.',422);
  }
}
