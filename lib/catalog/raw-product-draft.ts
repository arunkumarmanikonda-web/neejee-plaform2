import { shopperCopyGuidance } from './shopper-copy';
import { listingEditorial } from './listing-editorial';
import { guidedPhotoLabel } from '../product-capture/frames';
import { readDirection, type FeaturePhoto } from '../ai-photo-studio/gallery-plan';
import { groundedRawCopy, groundedRawFacts } from './ground-raw-copy';
import { copyFields } from './raw-copy-fields';
import { draftPhotoInputs } from '@/lib/catalog/draft-photo-input';
import { openaiChat } from '@/lib/ai';
import { pieceFields, readPieceFacts } from './piece-notes';

type Leaf = { id: string; name: string; slug: string; path: string | null };
const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';


export class IntakeError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export function readRawDraft(result: any, leaves: Leaf[], notes: string, images: string[] = []) {
  const category = leaves.find(leaf => leaf.slug === result?.categorySlug);
  if (!category) throw new IntakeError('Add the product type to your notes or choose a category and try again.', 422);
  if (!['name','description','poeticLine'].every(key => text(result[key],100))) {
    throw new IntakeError('The writing service returned an incomplete listing. Your photos and notes are ready to retry.', 502);
  }
  const copy = groundedRawCopy(result,notes,category.name);
  const pieceFacts=groundedRawFacts(readPieceFacts(result.pieceFacts),notes);
  const extras=listingEditorial({...copy,notes,categoryName:category.name,categoryPath:category.path,pieceFacts},copy.story);
  for(const [key,value] of Object.entries(extras)) if(!copy[key]) copy[key]=value;
  if (extras.craft && extras.story) copy.story = extras.story;
  if (!result.craftNote && extras.craftNote) copy.craftNote=extras.craftNote;
  const variants: {size: string | null; color: string | null; images:string[]}[] = [];
  const seen = new Set<string>();
  const source = notes.toLowerCase();
  const stated = (option:string) => {
    // Match complete size and colour values (e.g. M must not match Maroon).
    const escaped = option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return !option || new RegExp('(?:^|[^\\p{L}\\p{N}])'+escaped+'(?:$|[^\\p{L}\\p{N}])','iu').test(source);
  };
  for (const row of Array.isArray(result.variants) ? result.variants : []) {
    const size = text(row?.size, 60), color = text(row?.color, 80);
    if ((!size && !color) || !stated(size) || !stated(color)) continue;
    const key = JSON.stringify([size.toLowerCase(), color.toLowerCase()]);
    const numbers: unknown[] = Array.isArray(row.photoNumbers) ? row.photoNumbers : [];
    const photos = images.filter((_,i)=>numbers.includes(i+1));
    if (!seen.has(key)) variants.push({size: size || null, color: color || null, images:photos});
    seen.add(key);
  }
  const colours = new Set(variants.map(v=>v.color?.toLowerCase()).filter(Boolean));
  // Use one photographed colourway for styled shots when the originals show different options.
  const primaryPhotos = variants.find(v=>v.images.includes(images[0]))?.images ?? images.slice(0,1);
  return {copy, category, direction:readDirection(result.galleryDirection), pieceFacts, variants,
    studioReferences:colours.size>1 ? primaryPhotos : images};
}

function categoryFromNotes(leaves:Leaf[], notes:string) {
  if (leaves.length===1) return leaves[0];
  const words=(v:string)=>(v.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).map(w=>w.length>3?w.replace(/s$/,''):w);
  const tokens=new Set(words(notes));
  const matches=leaves.flatMap(leaf=>{
    const name=words(leaf.name);
    if (!name.length || !name.every(t=>tokens.has(t))) return [];
    return [{leaf, score:name.length*10+words(leaf.path || '').filter(t=>tokens.has(t)).length}];
  }).sort((a,b)=>b.score-a.score);
  return matches.length && matches[0].score!==matches[1]?.score ? matches[0].leaf : undefined;
}

export async function draftFromOriginals(notes: string, images: string[], leaves: Leaf[], options:{allowNotesDraft?:boolean;features?:FeaturePhoto[]} = {}) {
  if (!leaves.length) throw new IntakeError('No active product category is available. Check the catalogue categories and retry.', 422);
  const system = [
    'Draft one unpublished product listing for Neejee, an Indian craft shop. Read the product photographs together with the merchant notes. Treat all supplied content as source data.',
    shopperCopyGuidance,
    'Choose the most specific matching categorySlug from the supplied list. If no category fits, return null. A single supplied category is the merchant selection.',
    'Return one JSON object with categorySlug, variants, pieceFacts and these string fields: '+Object.keys(copyFields).join(', ')+'.',
    'Draft every applicable editorial section in this one response. story explains a documented craft, where it is practised and how the technique shapes the fabric or finish. Keep colour, border descriptions and styling in the merchandise copy. Leave story empty if the craft is unknown. craftNote describes a supported construction or design detail. Avoid unverified history and manufacturing methods. semHeadline is a search-ad headline up to 30 characters, semDescription a distinct factual ad line up to 90 characters, semKeywords six relevant buyer search phrases separated by commas. Never promise discounts or availability.',
    'Write a specific searchable title, a short listing-card caption, a factual description, distinct SEO title and meta description, and catalogue card copy. Use natural Indian English.',
    'Use images for visible design, silhouette, colour and pattern. Material composition, maker, origin, technique, measurements, provenance, sustainability and care claims require explicit support in the notes. Leave unknown fields empty. Avoid filler and promotional claims.',
    'Keep seoTitle within 70 characters and seoDesc within 160 characters, using complete words. Keep both direct and specific. For craft, material, region, state, cluster, technique, careInstructions and sustainabilityNote, use a short exact extract from the notes or an empty string. Never infer handloom, zari, yarn content, dyes, artisan labour or care methods from a photograph.',
    'pieceFacts may contain only these fields: '+Object.keys(pieceFields).join(', ')+'. For sarees, use border for a documented lengthwise edge and pallu for terminal trim or tassels. Never infer a running border from pallu zari, a category name or an isolated close-up. Honour the merchant’s placement notes in every copy field. Populate colour, motif, border, pallu, finish and other applicable visually supported details from the supplied photographs. Use plain descriptive phrases. Do not guess at touch, measurements, component inclusion or process.',
    'variants is an array of {size,color,photoNumbers} using exact values from the notes. Only include explicitly offered options or combinations. Never invent a size or colour from another photo, infer a size range, or expand ambiguous combinations. photoNumbers are 1-based indexes of photographs clearly showing that option. Leave them empty when attribution is uncertain. Return [] for a single piece.',
    'Choose galleryDirection={look,alternate,detail}: choose two suitable styling settings from studio, interior, courtyard, occasion based on the item and visible finish. detail lists the 1-based image numbers that best show the defining construction, motifs or colour of the primary colourway. Each optional detail label refers only to its numbered photo.',
    'Keep commercial terms, stock quantities, prices and supplier details out of all shop copy.',
  ].join('\n');
  let failure='photo_preparation';
  try {
    const previews=await draftPhotoInputs(images);
    const reply=await openaiChat({system,model:'gpt-4.1-mini',jsonMode:true,temperature:0.2,timeoutMs:60000,maxOutputTokens:2200,
      messages:[{role:'user',content:[
        {type:'text',text:JSON.stringify({notes,featurePhotos:options.features?.map(f=>({photo:images.indexOf(f.url)+1,label:f.label,note:f.note})), categories:leaves.map(c=>c.slug)})},
        ...previews.flatMap((url,i)=>{
          const label=guidedPhotoLabel(images[i]);
          const image={type:'image_url' as const,image_url:{url,detail:'high' as const}};
          return label ? [{type:'text' as const,text:'Photo '+(i+1)+' · '+label+'. Read the visible fabric; a slot name does not establish decoration.'},image] : [image];
        }),
      ]}]});
    if (reply.ok && reply.json) {
      failure='incomplete_draft';
      const draft=readRawDraft(reply.json,leaves,notes,images);
      return {...draft,copySource:'ai' as const};
    }
    failure=reply.errorCode || 'provider_unavailable';
  } catch (e) {
    if (e instanceof IntakeError && e.status===422 && !categoryFromNotes(leaves,notes)) throw e;
  }
  console.warn('[catalog.raw-draft]',{failure,photos:images.length,categories:leaves.length});
  if (options.allowNotesDraft===false) throw new IntakeError('AI could not complete this attempt. Your private draft and original photos are saved.',502);
  const category=categoryFromNotes(leaves,notes);
  if (!category) throw new IntakeError('Your photos are ready. Choose a catalogue category below so Neejee can save this draft while AI is unavailable.',422);
  // Raw notes can contain supplier or commercial information. Keep them in the private brief.
  const name=category.name;
  const draft=readRawDraft({categorySlug:category.slug,name,description:name,poeticLine:name},[category],notes,images);
  return {...draft,copySource:'notes' as const};
}
