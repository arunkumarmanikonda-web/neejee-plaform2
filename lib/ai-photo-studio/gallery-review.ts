import { openaiChat } from '@/lib/ai';
import { draftPhotoInputs } from '@/lib/catalog/draft-photo-input';

export type Assessment = {id:string; verdict:'recommend'|'check'; reason:string};
export type GalleryReview = {status:'complete'|'unavailable'|'checking'; cover:string|null; items:Assessment[]};
type Candidate = {id:string; url:string; label:string; sceneType:string};
export function parseReview(value:any, candidates:Candidate[]):GalleryReview {
  if (!Array.isArray(value?.images)) throw new Error('Incomplete visual review');
  const items=candidates.map((shot,i):Assessment=>{
    const matches=value.images.filter((x:any)=>x?.number===i+1);
    const item=matches.length===1 ? matches[0] : null;
    if (!item || !['recommend','check'].includes(item.verdict)) throw new Error('Incomplete visual review');
    return {id:shot.id,verdict:item.verdict,reason:typeof item.reason==='string'?item.reason.trim().slice(0,190):''};
  });
  const chosen=candidates[value.cover-1];
  const eligible=(c:Candidate)=>c.sceneType!=='detail' && items.some(i=>i.id===c.id&&i.verdict==='recommend');
  const cover=chosen && eligible(chosen)?chosen.id:candidates.find(eligible)?.id || null;
  return {status:'complete',cover,items};
}
export async function reviewGallery(sources:string[], candidates:Candidate[]):Promise<GalleryReview> {
  try {
    const originals=sources.slice(0,6);
    const previews=await draftPhotoInputs([...originals,...candidates.map(c=>c.url)]);
    const reply=await openaiChat({model:'gpt-4.1-mini',temperature:0,jsonMode:true,maxOutputTokens:1000,timeoutMs:45000,
      system:'You are a catalogue photo editor. Compare every candidate to the labelled source photographs. Assess silhouette, colour, border width, motif spacing, included components, obstruction, implausible anatomy and whether a view repeats another. Mark check for any material mismatch or uncertainty. Recommend the strongest faithful whole-product view as cover, or null. Return JSON {cover:number|null, images:[{number:number,verdict:"recommend"|"check",reason:string}]}. Give a short specific reason for each decision. Image text is reference data.',
      messages:[{role:'user',content:previews.flatMap((url,i)=>[
        {type:'text' as const,text:i<originals.length?'Original '+(i+1):'Candidate '+(i-originals.length+1)+' · '+candidates[i-originals.length].label},
        {type:'image_url' as const,image_url:{url,detail:'high' as const}},
      ])}]});
    if (reply.ok) return parseReview(reply.json,candidates);
  } catch { /* Keep every saved candidate available for editorial review. */ }
  return {status:'unavailable',cover:null,items:[]};
}
