import { shopperCopy } from './shopper-copy';
import { listingEditorial, mergePieceFacts } from './listing-editorial';
import { rawBriefSlug } from './creation-intake';
import { aiTextConfigured, openaiChat } from '@/lib/ai';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { notesPageType, notesSlug, notesTemplate, readPieceFacts, type PieceFacts } from './piece-notes';
import { productNarrativePrompt, readNarrativeEvidence, resolveSearchCopy, resolveProductNarrative, type ProductNarrative } from './product-narrative';
import { narrativeTitleIsFinal } from './narrative-fields';

type Input = Record<string, unknown>;
type Options = { useAI?:boolean; rewrite?:boolean; feedback?:string };
const value = (text:unknown) => typeof text === 'string' ? text.trim() : '';

export async function draftMerchandise(input:Input, options:Options = {}) {
  const evidence = readNarrativeEvidence(input);
  let proposed:unknown;
  let source:'facts'|'ai'='facts';
  if (options.useAI!==false && aiTextConfigured()) {
    const prompt = productNarrativePrompt(evidence);
    const guidance = value(options.feedback).slice(0,500);
    try {
      const result = await openaiChat({
        system:prompt.system,
        messages:[{role:'user',content:prompt.user + (guidance ? '\nEditorial preference (style only): ' + guidance : '')}],
        temperature:.25, jsonMode:true, timeoutMs:6500,
      });
      if (result.ok && result.json) { proposed=result.json; source='ai'; }
    } catch { /* The recorded facts also produce a complete draft when the provider is unavailable. */ }
  }
  const draft = resolveProductNarrative(evidence,proposed);
  if (input.keepTitle===true || (!options.rewrite && narrativeTitleIsFinal(input.name))) draft.name=value(input.name) || draft.name;
  if (!options.rewrite) {
    for(const field of ['shortName','poeticLine','description'] as const) {
      if(value(input[field])) draft[field]=value(input[field]);
    }
  }
  if (draft.shortName.toLowerCase()===draft.name.toLowerCase()) draft.shortName='';
  for (const field of ['name','shortName','poeticLine','description'] as const) draft[field]=shopperCopy(draft[field]);
  return {draft,source,search:resolveSearchCopy(evidence,draft,proposed)};
}

export async function authorNewProduct(input:Input, options:Options = {}) {
  const category = typeof input.categoryId==='string' ? await prisma.category.findUnique({
    where:{id:input.categoryId},select:{name:true,path:true},
  }) : null;
  const brief={...input,categoryName:category?.name || input.categoryName,categoryPath:category?.path || input.categoryPath};
  const result=await draftMerchandise(brief,options);
  const generated=editorialExtras(brief,result.draft,result.search);
  return {...result,draft:{...result.draft,...Object.fromEntries(Object.entries(generated).map(([key,text])=>[key,value(input[key]) || text]))}};
}

export function editorialExtras(input:Input,draft:ProductNarrative,search:{seoTitle?:string;seoDesc?:string}={}, rewriteStory=false) {
  const extras=listingEditorial({...draft,...input,description:value(input.description) || draft.description});
  const line=(s:string,n:number)=>s.length<=n?s:s.slice(0,n+1).replace(/\s+\S*$/,'').slice(0,n).trim();
  const result={...extras,story:!rewriteStory && value(input.story) && !value(input.story).startsWith('Place of making:') ? value(input.story) : extras.story,
    craftNote:value(input.craftNote) || extras.craftNote,seoTitle:search.seoTitle || line(draft.name,70),seoDesc:search.seoDesc || line(draft.description || draft.poeticLine,160),
    semHeadline:line(draft.shortName || draft.name,30),semDescription:line(draft.poeticLine || draft.description,90),
    semKeywords:[draft.name,value(input.categoryName),[extras.craft,value(input.material)].filter(Boolean).join(' ')].filter(Boolean).join(', ')};
  for (const field of ['story','craftNote','seoTitle','seoDesc','semDescription'] as const) result[field]=shopperCopy(result[field]);
  return result;
}

/** Persist source details atomically with the new product using the existing piece-notes store. */
export async function saveCreationFacts(tx:Prisma.TransactionClient, productId:string, input:unknown) {
  const facts=readPieceFacts(input);
  if (!Object.keys(facts).length) return;
  await tx.cmsPage.create({data:{slug:notesSlug(productId),title:'Piece notes · '+productId,pageType:notesPageType,
    template:notesTemplate,sections:facts,status:'PUBLISHED',publishedAt:new Date()}});
}

export async function savedProductFacts(productId:unknown):Promise<PieceFacts> {
  if (typeof productId!=='string' || !productId || productId.length>150) return {};
  const note=await prisma.cmsPage.findFirst({where:{slug:notesSlug(productId),pageType:notesPageType,template:notesTemplate},select:{sections:true}});
  return readPieceFacts(note?.sections);
}

export async function listingEvidence(input:Input):Promise<Input> {
  const id=value(input.productId);
  if (!id || id.length>150) return input;
  const [saved,brief]=await Promise.all([savedProductFacts(id),prisma.cmsPage.findUnique({where:{slug:rawBriefSlug(id)},select:{sections:true}})]);
  const raw=brief?.sections && typeof brief.sections==='object' && !Array.isArray(brief.sections) ? brief.sections : {};
  const suggestions=raw.suggestedCopy && typeof raw.suggestedCopy==='object' && !Array.isArray(raw.suggestedCopy) ? raw.suggestedCopy : {};
  return {...input,...Object.fromEntries(Object.entries(suggestions).filter(([key,v])=>value(v) && !value(input[key]))),notes:value(raw.notes),pieceFacts:mergePieceFacts(raw.suggestedPieceFacts,saved,input.pieceFacts)};
}

/** Reuse the reviewed observations from intake. Legacy records can draft from their private originals. */
export async function draftPieceDetails(input:Input) {
  const evidence=await listingEvidence(input);
  const known=readPieceFacts(evidence.pieceFacts);
  const vetted=readNarrativeEvidence(evidence);
  const facts=mergePieceFacts({colour:vetted.colour,border:vetted.border,pallu:vetted.pallu,motif:vetted.motif,contents:vetted.contents},known);
  const id=value(input.productId);
  if (!id || !aiTextConfigured()) return facts;
  const page=await prisma.cmsPage.findUnique({where:{slug:rawBriefSlug(id)},select:{sections:true}});
  const brief=page?.sections as {originals?:unknown;features?:unknown;notes?:string}|undefined;
  const originals=Array.isArray(brief?.originals)?brief.originals.filter((v):v is string=>typeof v==='string' && v.startsWith('/api/admin/raw-photos/')):[];
  const {readFeaturePhotos,referenceDirections}=await import('@/lib/ai-photo-studio/gallery-plan');
  const features=readFeaturePhotos(brief?.features,originals);
  const refs=[...new Set([...features.map(f=>f.url),...originals])].slice(0,8);
  if (!refs.length && !value(evidence.description) && !value(brief?.notes)) return facts;
  try {
    const {draftPhotoInputs}=await import('./draft-photo-input');
    const {groundedRawFacts}=await import('./ground-raw-copy');
    const {pieceFields}=await import('./piece-notes');
    const previews=refs.length?await draftPhotoInputs(refs):[];
    const notes=[value(brief?.notes),value(evidence.description),value(evidence.material)].join('. ');
    const reply=await openaiChat({system:'Draft physical product details for shoppers. Return a flat JSON object using only '+Object.keys(pieceFields).join(', ')+'. Respect merchant colour and border corrections and explicit reference assignments. Describe only confirmed or clearly visible features, with one concise phrase per field. Omit unknowns, unconfirmed contents, composition, size and care, and all references to photos or notes.',
      messages:[{role:'user',content:[{type:'text',text:JSON.stringify({notes,known:facts,references:referenceDirections(refs,features)})},...previews.map(url=>({type:'image_url' as const,image_url:{url,detail:'high' as const}}))]}],temperature:.2,jsonMode:true,timeoutMs:14500});
    return reply.ok ? mergePieceFacts(groundedRawFacts(readPieceFacts(reply.json),notes),facts) : facts;
  } catch { return facts; }
}
