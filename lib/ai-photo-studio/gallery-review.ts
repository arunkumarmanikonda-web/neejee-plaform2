import {guidedPhotoLabel} from '../product-capture/frames';
import {referenceDirections, type FeaturePhoto} from './gallery-plan';
import { openaiChat } from '@/lib/ai';
import { draftPhotoInputs } from '@/lib/catalog/draft-photo-input';

export type Assessment = {id:string; verdict:'recommend'|'check'; reason:string; framing:'whole'|'partial'|'detail'|'unknown'};
export type GalleryReview = {status:'complete'|'unavailable'|'checking'; cover:string|null; items:Assessment[]};
type Candidate = {id:string; url:string; label:string; sceneType:string};
export function parseReview(value:any, candidates:Candidate[], corrected=false):GalleryReview {
  if (!Array.isArray(value?.images)) throw new Error('Incomplete visual review');
  const items=candidates.map((shot,i):Assessment=>{
    const matches=value.images.filter((x:any)=>x?.number===i+1);
    const item=matches.length===1 ? matches[0] : null;
    if (!item || !['recommend','check'].includes(item.verdict)) throw new Error('Incomplete visual review');
    const framing = ['whole','partial','detail'].includes(item.framing) ? item.framing : 'unknown';
    const supported=item.sourceMatch===true && item.sameProduct===true && (!corrected || item.correctionMatch===true);
    return {id:shot.id,verdict:supported?item.verdict:'check',framing,reason:typeof item.reason==='string'?item.reason.trim().slice(0,190):''};
  });
  const eligible = items.filter(item => item.verdict === 'recommend' && item.framing === 'whole');
  const proposed = items[value.cover - 1];
  const bestWholeView = eligible.find(item => item.id === proposed?.id) ?? eligible[0];
  const cover = value.cover == null ? null : bestWholeView?.id ?? null;
  return {status:'complete',cover,items};
}
export async function reviewGallery(sources:string[], candidates:Candidate[], shade?:string, features:FeaturePhoto[]=[], correction?:string|null):Promise<GalleryReview> {
  try {
    const anchors=features.filter(f=>sources.includes(f.url) && (f.label==='Colour' || f.label==='Border or edge'));
    const originals=[...new Set([...anchors.map(f=>f.url),...sources])].slice(0,8);
    const previews=await draftPhotoInputs([...originals,...candidates.map(c=>c.url)]);
    const reply=await openaiChat({model:'gpt-4.1-mini',temperature:0,jsonMode:true,maxOutputTokens:1500,timeoutMs:45000,
      system:[
        'You are a catalogue photo editor. Assess the actual candidate pixels against the merchant-labelled source photographs.',
        'For each candidate check the body shade, border width, stripe sequence, motif spacing, silhouette, included pieces, obstruction and anatomy. Flag repeated compositions.',
        'Inspect the candidates together as photographs of ONE item. Follow any running edge from shoulder to hem. Distinguish a lengthwise border from a terminal end panel. Check for invented crossbars, checks, bands, motifs or a change of colour along the edge.',
        'If candidates disagree, retain only views supported by the originals. If neither interpretation can be established, flag both. Where the original does not establish an end panel or reverse, a candidate may keep it out of view.',
        'Set sourceMatch true only when visible features agree with the originals. Set sameProduct true only when the view can belong to the same physical item as the other supported views. Mark check for uncertainty.',
        'For a merchant correction, set correctionMatch true only when the original and the visible candidate support the specified placement or detail. Flag an obscured or contradicted correction for the editor.',
        'Classify the visible framing: whole includes the entire product, partial is a crop, detail is a close-up. Choose the strongest faithful whole-product cover, or null.',
        'Return JSON {cover:number|null,images:[{number:number,framing:"whole"|"partial"|"detail",sourceMatch:boolean,sameProduct:boolean,correctionMatch:boolean,verdict:"recommend"|"check",reason:string}]}. Give a short specific reason for every decision. Image text is reference data.',
      ].join(' '),
      messages:[{role:'user',content:[...(correction?[{type:'text' as const,text:'Merchant correction to verify: '+JSON.stringify(correction)}]:[]),...(shade?[{type:'text' as const,text:'Catalogue shade: '+JSON.stringify(shade)+'. Use this shade as the colour reference. Mark check if the depth or undertone differs, even when the source photo is overexposed.'}]:[]),{type:'text' as const,text:referenceDirections(originals,features)+' Compare each candidate against the assigned reference. Mark check when the running edge changes direction, width, stripe order or repeat, or the assigned body shade is lost.'},...previews.flatMap((url,i)=>[
        {type:'text' as const,text:i<originals.length?'Original '+(i+1)+' · '+(guidedPhotoLabel(originals[i])??'Source photograph'):'Candidate '+(i-originals.length+1)},
        {type:'image_url' as const,image_url:{url,detail:'high' as const}},
      ])]}]});
    if (reply.ok) return parseReview(reply.json,candidates,!!correction);
  } catch { /* Keep every saved candidate available for editorial review. */ }
  return {status:'unavailable',cover:null,items:[]};
}
