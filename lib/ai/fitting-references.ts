import { matchesShot, shotFileName, shotsFor } from '../product-capture/frames';
import { isSourcePhoto, rawPhotoPath } from '../catalog/raw-photo-reference';
import { readFeaturePhotos } from '../ai-photo-studio/gallery-plan';

export type FabricDetail = { role: 'pallu' | 'border' | 'colour' | 'motif'; image: string; note?:string };
const sareeShots = shotsFor('saree').map(shot => ({ id: shot.id, name: shotFileName('saree', shot) }));
function shotId(url:string) {
  return sareeShots.find(shot=>matchesShot(url,shot.name))?.id;
}

export function fittingReferences(variantImages: string[], productImages: string[], preferred: string | null, variantCount: number) {
  const images = [...new Set([...variantImages, ...(variantCount === 1 ? [preferred, ...productImages] : [])]
    .filter((image):image is string=>!!image?.trim() && !isSourcePhoto(image)))];
  const primary = images.find(url=>shotId(url)==='drape') || images.find(url=>shotId(url)==='body') ||
    images.find(url=>!shotId(url) && !/(?:^|[\W_])(?:swatch|border|close[-_ ]?up|detail|macro|pallu|texture)(?:[\W_]|$)/i.test(url.split(/[?#]/)[0].split('/').pop() || '')) || null;
  const details: FabricDetail[] = [];
  if (primary) for (const role of ['pallu','border'] as const) {
    const image = images.find(url=>shotId(url)===role);
    if (image) details.push({role, image});
  }
  return {primary, details};
}

export type FittingRefs = ReturnType<typeof fittingReferences>;

export function sareeEvidence(brief:unknown,sku:string,count:number,published:FittingRefs):FittingRefs {
  const data=brief as {originals?:unknown; variantSources?:Record<string,unknown>; features?:unknown}|null;
  const list=data?.variantSources?.[sku];
  const scoped=Array.isArray(list) && list.length ? list : count===1 ? data?.originals : [];
  const originals=Array.isArray(scoped)?scoped.filter((s):s is string=>typeof s==='string' && !!rawPhotoPath(s)):[];
  const features=readFeaturePhotos(data?.features,originals);
  const roleFor=(url:string)=>features.find(f=>f.url===url)?.label;
  const main=originals.find(u=>shotId(u)==='drape'&&!roleFor(u)) || originals.find(u=>shotId(u)==='body'&&!roleFor(u));
  const primary=main || published.primary;
  if(!primary)return {primary:null,details:[]};
  const details:FabricDetail[]=[];
  for(const f of features){
    const role=({'Colour':'colour','Border or edge':'border','Motif or buti':'motif'} as const)[f.label as 'Colour'|'Border or edge'|'Motif or buti'];
    if(role && !details.some(d=>d.role===role))details.push({role,image:f.url,note:f.note});
  }
  for(const role of ['border','pallu'] as const){
    const image=originals.find(url=>!roleFor(url) && shotId(url)===role) || published.details.find(d=>d.role===role)?.image;
    if(image && !details.some(d=>d.role===role))details.push({role,image});
  }
  return {primary,details};
}

export function fabricInstructions(details: FabricDetail[], first=3) {
  const guidance={
    colour:'is the merchant’s body colour reference. Match its depth and undertone across the garment.',
    border:'is the actual border. Preserve its relative width, stripe order, colour, repeats and continuous placement along the edge.',
    pallu:'is the actual pallu. Preserve its motif scale, panel layout, direction and end finish.',
    motif:'shows the actual motif. Preserve its scale, shape, position and spacing.',
  };
  return details.map((d,i)=>'Image '+(i+first)+' '+guidance[d.role]+(d.note?' Merchant description: '+JSON.stringify(d.note)+'.':''));
}

export const sareeDrape = 'Replace the original visible top and bottoms with a blouse and one continuous worn saree. Wrap it at the waist, form front pleats and carry the pallu diagonally across the torso and over the shoulder. For a seated person let the pleats bend over the knees with the fabric continuing to the waist and shoulder. A rectangle of cloth across the lap with the old shirt or trousers visible is a failed fitting. Use the body fabric across the broad areas and restrict the running edge to its actual width. If the free end is undocumented keep it folded. Preserve framing, seated or standing pose, hands, furnishings and objects in front of the person.';
