import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { isSourcePhoto } from '@/lib/catalog/raw-photo-reference';
import { recommendedPhotoIds } from './selection';
import { applyApprovedVariantsToProduct } from './generate';
import type { GalleryReview } from './gallery-review';

type Publication = {
  status:'requested'|'published'|'held';
  actor:string;
  images:string[];
  cover:string|null;
};

export async function publishQueuedSelections() {
  const jobs=await prisma.aiPhotoJob.findMany({
    where:{status:{in:['COMPLETED','FAILED']},variantId:null,gallerySpec:{path:['publication','status'],equals:'requested'}},
    select:{id:true},orderBy:{updatedAt:'asc'},take:3,
  });
  for (const {id} of jobs) {
    const published=await prisma.$transaction(async tx=>{
      const job=await tx.aiPhotoJob.findUniqueOrThrow({where:{id},include:{
        variants:{select:{id:true,decision:true}},product:{select:{id:true,status:true,slug:true,takedownAt:true,images:true,catalogueImageApproved:true,cataloguePreferredImage:true,category:{select:{slug:true}}}},
      }});
      const spec=job.gallerySpec as Prisma.JsonObject;
      const permission=spec.publication as unknown as Publication;
      const product=job.product;
      if (!product || permission?.status!=='requested') return;
      const review=job.galleryReview as unknown as GalleryReview|null;
      const ids=recommendedPhotoIds(review,job.variants);
      const eligible=ids.length && permission.actor && product.status==='ACTIVE' && !product.takedownAt && product.catalogueImageApproved &&
        product.cataloguePreferredImage===permission.cover && Array.isArray(permission.images) &&
        JSON.stringify(product.images)===JSON.stringify(permission.images) && !product.images.some(isSourcePhoto);
      const claim=await tx.aiPhotoJob.updateMany({where:{id,gallerySpec:{equals:spec as Prisma.InputJsonObject}},
        data:{gallerySpec:{...spec,publication:{...permission,status:eligible?'published':'held'}} as Prisma.InputJsonObject}});
      if (!claim.count || !eligible) return;
      const applied=await applyApprovedVariantsToProduct(id,ids,permission.actor,tx);
      // Keep the merchant’s existing approved angles. Only a recommended whole view displaces the cover.
      const lead=review?.cover && ids.includes(review.cover) ? applied.newImages[0] : permission.cover;
      const images=[...new Set([...(lead?[lead]:[]),...applied.newImages,...permission.images])];
      await tx.product.update({where:{id:product.id},data:{images,cataloguePreferredImage:images[0]}});
      return product;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000});
    if (published) {
      for (const path of ['/','/products','/products/'+published.slug,'/edits/sarees','/edits/clothing','/edits/suits','/edits/home','/edits/furniture']) revalidatePath(path);
      if (published.category) revalidatePath('/categories/'+published.category.slug);
    }
  }
  return jobs.length;
}
