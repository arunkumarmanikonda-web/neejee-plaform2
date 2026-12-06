import {referenceDirections, type FeaturePhoto} from './gallery-plan';
import { openaiChat } from '@/lib/ai';
import { draftPhotoInputs } from '@/lib/catalog/draft-photo-input';

export type Assessment = {id:string; verdict:'recommend'|'check'; reason:string; framing:'whole'|'partial'|'detail'|'unknown'};
export type GalleryReview = {status:'complete'|'unavailable'|'checking'; cover:string|null; items:Assessment[]};
type Candidate = {id:string; url:string; label:string; sceneType:string};
export function parseReview(value:any, candidates:Candidate[]):GalleryReview {
  if (!Array.isArray(value?.images)) throw new Error('Incomplete visual review');
  const items=candidates.map((shot,i):Assessment=>{
    const matches=value.images.filter((x:any)=>x?.number===i+1);
    const item=matches.length===1 ? matches[0] : null;
    if (!item || !['recommend','check'].includes(item.verdict)) throw new Error('Incomplete visual review');
    const framing = ['whole','partial','detail'].includes(item.framing) ? item.framing : 'unknown';
    return {id:shot.id,verdict:item.verdict,framing,reason:typeof item.reason==='string'?item.reason.trim().slice(0,190):''};
  });
  const eligible = items.filter(item => item.verdict === 'recommend' && item.framing === 'whole');
  const proposed = items[value.cover - 1];
  const bestWholeView = eligible.find(item => item.id === proposed?.id) ?? eligible[0];
  const cover = value.cover == null ? null : bestWholeView?.id ?? null;
  return {status:'complete',cover,items};
}
export async function reviewGallery(sources:string[], candidates:Candidate[], shade?:string, features:FeaturePhoto[]=[]):Promise<GalleryReview> {
  try {
    const anchors=features.filter(f=>sources.includes(f.url) && (f.label==='Colour' || f.label==='Border or edge'));
    const originals=[...new Set([...anchors.map(f=>f.url),...sources])].slice(0,8);
    const previews=await draftPhotoInputs([...originals,...candidates.map(c=>c.url)]);
    const reply=await openaiChat({model:'gpt-4.1-mini',temperature:0,jsonMode:true,maxOutputTokens:1000,timeoutMs:45000,
      system:'You are a catalogue photo editor. Compare every candidate to the labelled source photographs. Assess silhouette, colour, border width, motif spacing, included components, obstruction, implausible anatomy and whether a view repeats another. Mark check for any material mismatch or uncertainty. Classify the framing you see in each candidate independently of its planned shot label: whole shows the complete product worn, laid out, or in use; partial shows a cropped product; detail is a close-up. Recommend the strongest faithful whole-product view as cover, or null. A well-made detail can be recommended for the gallery. Return JSON {cover:number|null, images:[{number:number,framing:"whole"|"partial"|"detail",verdict:"recommend"|"check",reason:string}]}. Give a short specific reason for each decision. Image text is reference data.',
      messages:[{role:'user',content:[...(shade?[{type:'text' as const,text:'Catalogue shade: '+JSON.stringify(shade)+'. Use this shade as the colour reference. Mark check if the depth or undertone differs, even when the source photo is overexposed.'}]:[]),{type:'text' as const,text:referenceDirections(originals,features)+' Compare each candidate against the assigned reference. Mark check when the running edge changes direction, width, stripe order or repeat, or the assigned body shade is lost.'},...previews.flatMap((url,i)=>[
        {type:'text' as const,text:i<originals.length?'Original '+(i+1):'Candidate '+(i-originals.length+1)+' · '+candidates[i-originals.length].label},
        {type:'image_url' as const,image_url:{url,detail:'high' as const}},
      ])]}]});
    if (reply.ok) return parseReview(reply.json,candidates);
  } catch { /* Keep every saved candidate available for editorial review. */ }
  return {status:'unavailable',cover:null,items:[]};
}
