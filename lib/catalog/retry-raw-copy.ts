import { saveCreationFacts } from './narrative-service';
import { notesSlug, readPieceFacts } from './piece-notes';
import {readFeaturePhotos} from '../ai-photo-studio/gallery-plan';
import { prisma } from '@/lib/prisma';
import { storagePathFromPublicUrl } from '@/lib/storage';
import { intakeReferences, rawBriefSlug } from './creation-intake';
import { intakeCategories } from './intake-categories';
import { draftFromOriginals } from './raw-product-draft';

const queued='raw-copy-queued', running='raw-copy-running';
const rawPages={pageType:'product-intake',template:'SYSTEM_JSON',status:'DRAFT' as const};
const asObject=(value:unknown):Record<string,any>=>value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,any> : {};

// A claim is consumed before any provider call. Only a new staff request may retry a failed or interrupted call.
export async function queueRawCopy(id:string) {
  const [product,brief]=await Promise.all([
    prisma.product.findUnique({where:{id},select:{status:true,updatedAt:true}}),
    prisma.cmsPage.findFirst({where:{...rawPages,slug:rawBriefSlug(id)}}),
  ]);
  if (product?.status!=='DRAFT' || !brief) return false;
  const source=asObject(brief.sections);
  if (source.copySource!=='notes' && source.copySource!=='recovered') return false;
  if (brief.tags.includes(queued) || brief.tags.includes(running)) return true;
  const saved=await prisma.cmsPage.updateMany({where:{id:brief.id,updatedAt:brief.updatedAt},data:{
    tags:[...brief.tags,queued],sections:{...source,copyAttempt:'queued',copyBaseAt:product.updatedAt.toISOString()},
  }});
  return !!saved.count;
}

export async function runRawCopy(id:string) {
  const brief=await prisma.cmsPage.findFirst({where:{...rawPages,slug:rawBriefSlug(id),tags:{has:queued}}});
  if (!brief) return;
  const source=asObject(brief.sections);
  const tags=brief.tags.filter(t=>t!==queued && t!==running);
  const claim=await prisma.cmsPage.updateMany({where:{id:brief.id,updatedAt:brief.updatedAt,tags:{has:queued}},
    data:{tags:[...tags,running],sections:{...source,copyAttempt:'running'}}});
  if (!claim.count) return;
  const claimed={id:brief.id,tags:{has:running}};
  try {
    const product=await prisma.product.findFirst({where:{id,status:'DRAFT'},select:{category:{select:{id:true,name:true,slug:true,path:true}}}});
    const refs=intakeReferences(source.originals,storagePathFromPublicUrl);
    if (!product || !refs.length || !source.notes) throw Error('invalid_brief');
    // Reproduce the original unclassified submission for a restored brief.
    const categories = source.copySource === 'recovered' ? await intakeCategories() : [product.category];
    const draft = await draftFromOriginals(source.notes, refs, categories, {allowNotesDraft:false,features:readFeaturePhotos(source.features,refs)});
    await prisma.$transaction(async tx=>{
      const apply=await tx.product.updateMany({where:{id,status:'DRAFT',updatedAt:new Date(source.copyBaseAt)},
        data:draft.copy});
      if (apply.count && Object.keys(draft.pieceFacts).length) {
        const facts=await tx.cmsPage.findUnique({where:{slug:notesSlug(id)},select:{id:true,sections:true,updatedAt:true}});
        if (!facts) await saveCreationFacts(tx,id,draft.pieceFacts);
        else await tx.cmsPage.updateMany({where:{id:facts.id,updatedAt:facts.updatedAt},data:{sections:{...draft.pieceFacts,...readPieceFacts(facts.sections)}}});
      }
      // If an editor saved changes during the job, present the suggestion without replacing those changes.
      await tx.cmsPage.updateMany({where:claimed,data:{tags,sections:{...source,copyAttempt:'complete',
        suggestedPieceFacts:draft.pieceFacts, suggestedCategory:draft.category.slug,
        copySource:apply.count ? 'ai' : source.copySource, ...(apply.count ? {} : {suggestedCopy:draft.copy})}}});
    });
  } catch {
    await prisma.cmsPage.updateMany({where:claimed,data:{tags,sections:{...source,copyAttempt:'failed'}}});
  }
}

export async function processQueuedRawCopy() {
  const interrupted=await prisma.cmsPage.findMany({where:{...rawPages,tags:{has:running},updatedAt:{lt:new Date(Date.now()-10*60_000)}},take:5});
  for (const brief of interrupted) await prisma.cmsPage.updateMany({where:{id:brief.id,updatedAt:brief.updatedAt,tags:{has:running}},
    data:{tags:brief.tags.filter(t=>t!==running),sections:{...asObject(brief.sections),copyAttempt:'failed'}}});
  const next=await prisma.cmsPage.findFirst({where:{...rawPages,tags:{has:queued}},select:{slug:true},orderBy:{updatedAt:'asc'}});
  if (!next) return false;
  await runRawCopy(next.slug.slice(rawBriefSlug('').length));
  return true;
}
