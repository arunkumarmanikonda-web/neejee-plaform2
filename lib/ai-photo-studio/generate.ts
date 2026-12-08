import type { Prisma } from '@prisma/client';
// AI Photo Studio orchestrator.
//
// Given an AiPhotoJob row (already persisted with sourceImageUrls + strategy):
//   1. Resolve strategy → ordered list of N scene presets
//   2. For each scene, call fal-ai/nano-banana-pro/edit with the source
//      image(s) as Kontext reference + a strict-preservation prompt
//   3. Persist each output as AiPhotoVariant (decision=PENDING)
//   4. Update job status COMPLETED / FAILED
//
// We use fal-ai/nano-banana-pro/edit (multi-reference) because:
//   - It accepts an array of `image_urls` as design references
//   - It's significantly better at preserving the reference than text-only
//   - It still respects aspect ratio + composition prompts

import { bannerJobId, draftBannerId, intakeJobId, rawBriefSlug, reviewedImages } from '@/lib/catalog/creation-intake';
import {providerPhoto,publishStudioPreview} from '@/lib/catalog/raw-photo-storage';
import { productPhotoGuidance } from './product-correction';
import { storeStudioImage } from './store-image';
import { buildGallery, galleryFamily, readDirection, referenceDirections } from './gallery-plan';
import { advanceGallery } from './gallery-worker';
import type { GalleryReview } from './gallery-review';
import { prisma } from '@/lib/prisma';
import { runCreativeImages } from '@/lib/ai/creative-images';
import { STRATEGIES, type StrategyKey, type ScenePreset } from './category-strategies';
import { buildFullPrompt, catalogueShade } from './preserve-prompts';
import { PHOTO_STUDIO_MODEL } from './model';

// fal-ai/nano-banana-pro/edit supports these aspect ratios:
//   auto, 21:9, 16:9, 3:2, 4:3, 5:4, 1:1, 4:5, 3:4, 2:3, 9:16
// Our scene presets are already restricted to this set.

export type RunJobResult = {
  ok: boolean;
  variantCount: number;
  failedCount: number;
  firstError?: string;
};

// Both the editor and the scheduled worker may see a queued job. Only one can claim it.
export async function runAiPhotoJob(jobId: string): Promise<RunJobResult> {
  const current = await prisma.aiPhotoJob.findUnique({where:{id:jobId},select:{gallerySpec:true}});
  if (current?.gallerySpec) return advanceGallery(jobId);
  const claim = await prisma.aiPhotoJob.updateMany({where:{id:jobId,status:'QUEUED'},
    data:{status:'RUNNING',startedAt:new Date(),completedAt:null,errorMessage:null}});
  if (!claim.count) return {ok:false,variantCount:0,failedCount:0,firstError:'Already claimed or finished'};
  try { return await generateClaimedJob(jobId); }
  catch (error) {
    const message=error instanceof Error ? error.message.slice(0,500) : 'Photo generation did not finish.';
    await prisma.aiPhotoJob.updateMany({where:{id:jobId,status:'RUNNING'},data:{status:'FAILED',completedAt:new Date(),errorMessage:message}});
    return {ok:false,variantCount:0,failedCount:1,firstError:message};
  }
}
async function generateClaimedJob(jobId: string): Promise<RunJobResult> {
  const job = await prisma.aiPhotoJob.findUnique({
    where: { id: jobId },
    include: {
      product: { select: { name: true, craft: true, variants:{select:{color:true}}, category: { select: { name: true, slug: true } } } },
      // v23.29 — variant scope: pulls colour/size so the prompt can anchor on them
      variant: { select: { color: true, colorHex: true, size: true, material: true, sku: true } },
    },
  });
  if (!job) throw new Error('Job not found');
  if (!job.sourceImageUrls || job.sourceImageUrls.length === 0) {
    await prisma.aiPhotoJob.update({
      where: { id: jobId },
      data: { status: 'FAILED', errorMessage: 'No source images provided' },
    });
    return { ok: false, variantCount: 0, failedCount: 0, firstError: 'No source images' };
  }

  const strategy = STRATEGIES[job.strategy as StrategyKey];
  if (!strategy) {
    await prisma.aiPhotoJob.update({
      where: { id: jobId },
      data: { status: 'FAILED', errorMessage: `Unknown strategy: ${job.strategy}` },
    });
    return { ok: false, variantCount: 0, failedCount: 0, firstError: 'Unknown strategy' };
  }

  // Build the list of scenes to generate.
  // Strategy provides N scenes; we use the first `variantCount`.
  const isBanner = !!job.productId && job.id === bannerJobId(job.productId);
  const wideScene: ScenePreset = { sceneType:'hero', sceneNote:'Wide homepage banner', aspectRatio:'16:9',
    composition:strategy.scenes[0].composition + '. Wide horizontal campaign photograph. Keep the full product in frame on the right, with quiet negative space at left for the shop headline. No lettering, graphics or watermarks.' };
  const family=galleryFamily([job.categorySlug,job.product?.category?.name,job.product?.name].filter(Boolean).join(' '));
  const extended=family==='unstitched' || job.variantCount>strategy.scenes.length;
  const guidance=await productPhotoGuidance(job.productId,job.sourceImageUrls);
  const recipes=extended && !isBanner ? buildGallery({version:1,family,direction:readDirection(null),features:guidance.features},strategy.key,job.sourceImageUrls,job.variantCount,[]) : null;
  const extra=recipes ? recipes.map(r=>({
    sceneType:r.sceneType,sceneNote:r.label,aspectRatio:r.aspect,composition:r.composition,
  })):strategy.scenes;
  const scenes:ScenePreset[] = isBanner ? [wideScene] : extra.slice(0,job.variantCount);
  if (job.addScaleShot && strategy.scaleShot) {
    // Replace the last scene with the scale shot if requested
    scenes[scenes.length - 1] = strategy.scaleShot;
  }


  const providerReferences=await Promise.all(job.sourceImageUrls.map(providerPhoto));
  const productLabel = job.product?.name || 'craft product';
  const craft = job.product?.craft || job.product?.category?.name || null;

  // When the job is scoped to a variant, build a colour/material anchor that
  // gets appended to every prompt and to the preserve-header. This forces the
  // model to use THIS variant's exact colour, not a generic version.
  const variantAnchor = job.variant
    ? `This particular piece is the ${[
        job.variant.color,
        job.variant.size,
        job.variant.material,
      ].filter(Boolean).join(' / ')} variant${job.variant.colorHex ? ` (approx ${job.variant.colorHex})` : ''}. Reproduce EXACTLY the colour, finish, and material shown in the reference images for this variant. Do NOT shift to a different colour even slightly.`
    : null;

  const signedBySource=new Map(job.sourceImageUrls.map((url,i)=>[url,providerReferences[i]]));
  const correction=job.regenerationFeedback || guidance.note;
  // Generate all scenes in parallel
  const results = await Promise.all(
    scenes.map(async (scene, index) => {
      const effectiveModel = scene.modelOverride ?? job.modelArchetype ?? 'warm';
      // Merge any per-variant anchor into the regeneration-feedback channel,
      // which buildFullPrompt already weaves into the tail of the prompt.
      const combinedFeedback = [correction, variantAnchor]
        .filter(Boolean)
        .join('\n\n');

      const recipe=scene===strategy.scaleShot?null:recipes?.[index];
      const images=recipe ? recipe.refs.map(url=>signedBySource.get(url)!) : providerReferences;
      const composition=recipe ? scene.composition : [scene.composition,referenceDirections(job.sourceImageUrls,guidance.features)].filter(Boolean).join(' ');
      const prompt = buildFullPrompt({
        composition,
        modelArchetype: effectiveModel,
        stylePreset: job.stylePreset,
        productName: productLabel,
        catalogueShade: catalogueShade(job.variant?.color,job.product?.variants),
        craft,
        strategyKey: job.strategy,
        regenerationFeedback: combinedFeedback || null,
      });

      try {
        const folder = job.productId ? 'products/'+job.productId+'/creatives' : 'catalogue-photography';
        const path = folder+'/'+jobId+'-'+index+'.jpg';
        const r = await runCreativeImages({
          folder: 'catalogue-photography',
          aspect: scene.aspectRatio,
          objectPath: path,
          endpoint: PHOTO_STUDIO_MODEL,
          input: {
            prompt,
            // Multi-reference: pass ALL source images so the model has full design context
            image_urls: images,
            num_images: 1,
            aspect_ratio: scene.aspectRatio,
            output_format: 'jpeg',
            resolution: '2K',
            // safety_tolerance: '4' is default
          },
          timeoutMs: 180_000,
        });

        let url: string | undefined = r.data?.images?.[0]?.url;
        if (r.ok && url && !r.stored) {
          url=await storeStudioImage(url,path);
        }
        return { scene, ok: r.ok && !!url, url, error: r.error, prompt };
      } catch (error) {
        return {scene,ok:false,url:undefined,error:error instanceof Error ? error.message : 'Photo generation failed.',prompt};
      }
    })
  );

  const generated = results.flatMap(r => r.ok && r.url ? [{
    jobId, url:r.url, sceneType:r.scene.sceneType, sceneNote:r.scene.sceneNote, decision:'PENDING' as const,
  }] : []);
  const failed = results.filter(result=>!result.ok);
  const firstError = failed[0]?.error || (failed.length ? 'The provider could not render this scene.' : undefined);
  await prisma.$transaction(async tx => {
    if (isBanner && job.productId && generated[0]) {
      await tx.banner.updateMany({where:{id:draftBannerId(job.productId), active:false, image:null}, data:{image:generated[0].url}});
    }
    if (generated.length) await tx.aiPhotoVariant.createMany({data:generated});
    await tx.aiPhotoJob.update({where:{id:jobId},data:{
      imagePrompt:results[0]?.prompt || null,
      status:generated.length ? 'COMPLETED' : 'FAILED', completedAt:new Date(), errorMessage:firstError || null,
    }});
  });
  return {ok:!!generated.length,variantCount:generated.length,failedCount:failed.length,firstError};
}

async function originalPhotos(job:{id:string;productId:string | null;sourceImageUrls:string[]}, db:Prisma.TransactionClient=prisma) {
  if (!job.productId || job.id!==intakeJobId(job.productId)) return job.sourceImageUrls;
  const brief = await db.cmsPage.findUnique({where:{slug:rawBriefSlug(job.productId)},select:{sections:true}});
  const source = brief?.sections;
  const originals = source && typeof source==='object' && !Array.isArray(source) ? source.originals : null;
  return Array.isArray(originals) ? originals.filter((url):url is string=>typeof url==='string') : job.sourceImageUrls;
}

/**
 * After admin approves variants, swap them into Product.images.
 * Default behaviour (per locked spec): AUTO-REPLACE — AI variants become the
 * product images, raw shots are archived (their variant rows get decision=ARCHIVED
 * but the URLs are still in sourceImageUrls).
 */
/**
 * Re-apply ALL currently-APPROVED variants of a job back into Product.images
 * (or Variant.images when the job is scoped to a variant).
 * Use when admin previously approved variants but Product.images was left empty
 * (e.g. due to an earlier apply call that failed silently), or when admin wants
 * to revert to a previous approved set without regenerating.
 *
 * No new variant decisions are made — we just re-push the URLs.
 */
export async function reapplyApprovedVariantsToProduct(jobId: string) {
  const job = await prisma.aiPhotoJob.findUnique({
    where: { id: jobId },
    include: {
      variants: { where: { decision: 'APPROVED' } },
      product: { select: { id: true, images: true } },
      variant: { select: { id: true, images: true, color: true, sku: true } },
    },
  });
  if (!job) throw new Error('Job not found');
  if (job.productId && job.id===bannerJobId(job.productId)) throw new Error('Review this creative in Banners.');
  if (!job.productId || !job.product) throw new Error('Job has no product attached');
  const targetProductId = job.productId;
  if (job.variants.length === 0) throw new Error('No APPROVED variants found on this job. Select and apply variants first.');

  // Use the same ordering rule as the initial apply
  const sceneOrder: Record<string, number> = { hero: 0, lifestyle: 1, detail: 2, scale: 3 };
  const sorted = [...job.variants].sort(
    (a, b) => (sceneOrder[a.sceneType] ?? 9) - (sceneOrder[b.sceneType] ?? 9)
  );
  // Honour any stored productImageIndex from the original apply (if present)
  sorted.sort((a, b) => {
    if (a.productImageIndex != null && b.productImageIndex != null) {
      return a.productImageIndex - b.productImageIndex;
    }
    return 0;
  });

  const newImageUrls = reviewedImages(job.id, sorted.map(v => v.url), await originalPhotos(job));

  // Variant-scoped job → write to Variant.images. Otherwise → Product.images.
  if (job.variantId && job.variant) {
    await prisma.variant.update({
      where: { id: job.variantId },
      data: { images: newImageUrls },
    });
    return {
      applied: sorted.length,
      replaced: job.variant.images.length,
      newImages: newImageUrls,
      scope: 'variant' as const,
      variantId: job.variantId,
      variantLabel: job.variant.color || job.variant.sku,
    };
  }

  await prisma.product.update({
    where: { id: job.productId },
    data: { images: newImageUrls, cataloguePreferredImage:newImageUrls[0], catalogueImageApproved:true },
  });
  return {
    applied: sorted.length,
    replaced: job.product.images.length,
    newImages: newImageUrls,
    scope: 'product' as const,
  };
}

export async function applyApprovedVariantsToProduct(jobId: string, approvedVariantIds: string[], actorUserId: string, transaction?:Prisma.TransactionClient) {
  const job = await (transaction??prisma).aiPhotoJob.findUnique({
    where: { id: jobId },
    include: {
      variants: true,
      product: { select: { id: true, images: true } },
      variant: { select: { id: true, images: true, color: true, sku: true } },
    },
  });
  if (!job) throw new Error('Job not found');
  if (job.productId && job.id===bannerJobId(job.productId)) throw new Error('Review this creative in Banners.');
  if (!job.productId || !job.product) throw new Error('Job has no product attached');
  const targetProductId = job.productId;

  const proofId=job.id+'-view-1';
  const spec=job.gallerySpec as unknown as {family?:string;correction?:{approvedProof?:string}}|null;
  const review=job.galleryReview as unknown as GalleryReview|null;
  if (spec?.family==='saree' && spec.correction && job.variants.some(v=>approvedVariantIds.includes(v.id) &&
      (v.decision==='REJECTED' || review?.items?.some(item=>item.id===v.id && item.verdict==='check')))) {
    throw Error('A selected saree view failed its fabric check. Choose reviewed views only.');
  }
  if (spec?.correction && !spec.correction.approvedProof && approvedVariantIds.includes(proofId) &&
      (review?.items?.some(v=>v.id===proofId && v.verdict==='check') || job.variants.some(v=>v.id===proofId && v.decision==='REJECTED'))) {
    throw Error('This proof failed its fabric check and cannot be applied.');
  }
  if (job.variants.some(v=>v.decision==='ARCHIVED' && approvedVariantIds.includes(v.id))) throw Error('This view was withdrawn. Select a current studio view.');
  const approvedVariants = job.variants.filter(v => approvedVariantIds.includes(v.id));
  if (approvedVariants.length === 0) throw new Error('No variants selected');

  // Order: hero first, then lifestyle, then detail, then scale
  const sceneOrder: Record<string, number> = { hero: 0, lifestyle: 1, detail: 2, scale: 3 };
  approvedVariants.sort((a, b) => (sceneOrder[a.sceneType] ?? 9) - (sceneOrder[b.sceneType] ?? 9));

  const priorCover=(job.variantId?job.variant?.images:job.product.images)?.[0];
  const cover=spec?.family==='saree' && spec.correction
    ? approvedVariants.find(v=>v.url===priorCover)?.id
    : review?.cover;
  if (cover) approvedVariants.sort((a,b)=>Number(b.id===cover)-Number(a.id===cover));
  if (approvedVariants.length !== new Set(approvedVariantIds).size) throw new Error('An image does not belong to this photo job.');
  const promoted=await Promise.all(approvedVariants.map(v=>publishStudioPreview(v.url)));
  const newImageUrls=reviewedImages(job.id,promoted,await originalPhotos(job,transaction));
  if (!newImageUrls.length || newImageUrls.length!==promoted.length) throw Error('Select finished studio views for the listing.');

  const apply = async (tx:Prisma.TransactionClient) => {
    // Variant-scoped → write to Variant.images. Otherwise → Product.images.
    if (job.variantId && job.variant) {
      await tx.variant.update({
        where: { id: job.variantId },
        data: { images: newImageUrls },
      });
    } else {
      await tx.product.update({
        where: { id: targetProductId },
        data: { images: newImageUrls, cataloguePreferredImage:newImageUrls[0], catalogueImageApproved:true },
      });
    }

    if (!job.variantId && job.gallerySpec && job.sourceImageUrls.length) {
      const matching=await tx.variant.findMany({where:{productId:targetProductId,images:{hasSome:job.sourceImageUrls}},select:{id:true,images:true}});
      for (const variant of matching) {
        if (variant.images.every(url=>job.sourceImageUrls.includes(url))) await tx.variant.updateMany({
          where:{id:variant.id,images:{equals:variant.images}},
          data:{images:newImageUrls},
        });
      }
    }

    // Mark approved variants
    const now = new Date();
    await tx.aiPhotoVariant.updateMany({
      where: { jobId, id: { in: approvedVariants.map(v=>v.id) } },
      data: { decision: 'APPROVED', decidedAt: now, decidedByUserId: actorUserId },
    });
    // Reject the rest
    const rejectedIds = job.variants
      .filter(v => !approvedVariantIds.includes(v.id) && (v.decision === 'PENDING' || v.decision === 'APPROVED'))
      .map(v => v.id);
    if (rejectedIds.length > 0) {
      await tx.aiPhotoVariant.updateMany({
        where: { id: { in: rejectedIds } },
        data: { decision: 'REJECTED', decidedAt: now, decidedByUserId: actorUserId },
      });
    }

    // Set productImageIndex for approved (in order)
    for (let i = 0; i < approvedVariants.length; i++) {
      await tx.aiPhotoVariant.update({
        where: { id: approvedVariants[i].id },
        data: { productImageIndex: i, url:promoted[i] },
      });
    }
  };
  if (transaction) await apply(transaction);
  else await prisma.$transaction(apply);

  return {
    applied: approvedVariants.length,
    replaced: job.variantId && job.variant
      ? job.variant.images.length
      : job.product.images.length,
    newImages: newImageUrls,
    scope: job.variantId ? ('variant' as const) : ('product' as const),
    variantId: job.variantId || undefined,
    variantLabel: job.variant?.color || job.variant?.sku || undefined,
  };
}
