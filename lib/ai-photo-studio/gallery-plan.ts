import { capturedShot, guidedPhotoLabel } from '../product-capture/frames';
import { STRATEGIES, type ScenePreset, type StrategyKey } from './category-strategies';

export const featureTypes = ['Motif or buti', 'Colour', 'Border or edge', 'Texture or finish', 'Construction', 'Included piece', 'Other detail'] as const;
export type FeaturePhoto = {url:string; label:string; note:string};
export const maxExtraPhotos = 8;
export const maxIntakePhotos = 10 + maxExtraPhotos;
export const looks = {
  studio:'Soft neutral studio daylight, quiet backdrop, sparse styling.',
  interior:'An understated lived-in interior, window light and muted furniture. Keep props visually subordinate.',
  courtyard:'A shaded courtyard, uncluttered stone surfaces and soft reflected daylight.',
  occasion:'A restrained occasion setting, neutral light on the product and one understated styling accent.',
};
export type Look = keyof typeof looks;
export type Direction = {look:Look; alternate:Look; detail:number[]};
export function readDirection(value:any):Direction {
  const valid=(s:unknown):s is Look=>typeof s==='string' && Object.hasOwn(looks,s);
  return {look:valid(value?.look)?value.look:'studio',alternate:valid(value?.alternate)?value.alternate:'interior',
    detail:Array.isArray(value?.detail)?value.detail.filter((i:unknown)=>typeof i==='number'&&Number.isInteger(i)&&i>=1&&i<=maxIntakePhotos):[]};
}

export function readFeaturePhotos(input:unknown, originals:string[]):FeaturePhoto[] {
  if (!Array.isArray(input)) return [];
  const used = new Set<string>();
  return input.flatMap(row=>{
    if (!row || !originals.includes(row.url) || used.has(row.url)) return [];
    used.add(row.url);
    return [{url:row.url,label:featureTypes.includes(row.label)?row.label:'Other detail',
      note:typeof row.note==='string'?row.note.trim().slice(0,120):''}];
  }).slice(0,maxExtraPhotos);
}

export function referenceDirections(refs:string[], features:FeaturePhoto[]) {
  const slots=refs.flatMap((url,index)=>{
    const label=guidedPhotoLabel(url);
    return label ? ['Reference '+(index+1)+' is the guided '+label+' photograph.'] : [];
  });
  if (slots.length) slots.push('Capture slots describe the intended view. Use visible pixels and individual observations to locate features.');
  if (refs.some(url=>capturedShot(url)?.guide==='saree')) {
    slots.push('An edge close-up may depict the terminal pallu. Blouse trim belongs to the blouse. Never extend that decoration onto a plain body edge.');
  }
  const observations=features.flatMap(feature=>{
    const index=refs.indexOf(feature.url);
    if (index<0) return [];
    const rule = feature.label==='Colour' ? 'Match this reference for the body colour, depth and undertone in every view.'
      : feature.label==='Border or edge' ? 'Match this edge only at its photographed location. Keep terminal trim on the end panel and lengthwise trim on the documented side.' : '';
    return ['Reference '+(index+1)+' ('+feature.label+'). '+rule+(feature.note ? ' Merchant observation: '+JSON.stringify(feature.note)+'.' : '')];
  });
  return [...slots,...observations].join(' ');
}

export function galleryFamily(category:string) {
  const name=category.toLowerCase().replace(/[-_/]/g,' ');
  if (/\bunstitched\b|dress material|semi stitched/.test(name)) return 'unstitched';
  if (/\bsarees?\b|\bsari[s]?\b/.test(name)) return 'saree';
  if (/\bsuits?\b|kurta sets?|salwar|kameez|anarkali|sharara sets?/.test(name)) return 'suit';
  return 'other';
}
export type Family=ReturnType<typeof galleryFamily>;
export function gallerySize(family:Family, references:number) {
  return (family==='other'?4:6) + (references>=2?1:0) + (references>=4?1:0);
}
export type GallerySpec = {version:1; family:Family; direction:Direction; features:FeaturePhoto[]; falOnly?:boolean; correction?:{targetCount:number; approvedProof?:string}};
export type GalleryRecipe = {label:string; sceneType:ScenePreset['sceneType']; aspect:ScenePreset['aspectRatio']; composition:string; refs:string[]; look:Look};
type View=[label:string, type:ScenePreset['sceneType'], composition:string, reference?:string];

const saree:View[]=[
  ['Full drape','hero','Full-length three-quarter standing pose with the shoulder, pleats and hem in frame. Style the adult model simply.'],
  ['Pallu spread','detail','Show the photographed pallu spread across an arm with the change of pattern and finished edge clearly visible.','pallu'],
  ['Body edge detail','detail','Show the body meeting a lengthwise edge in close-up. Copy the photographed finish, including a plain selvedge when present.','border'],
  ['Seated drape','lifestyle','Use a seated editorial pose with the fabric falling naturally over the knee and the pallu visible.'],
  ['Motif close-up','detail','Frame the most distinctive visible pattern at the scale shown in the relevant original. For plain cloth show its surface.','motif'],
  ['Pleats in motion','lifestyle','A measured walking pose seen from the front, with clear pleat fall and an unobstructed hem.'],
  ['Shoulder and finish','detail','Frame the shoulder diagonally to show the documented edge and surface. Keep accessories outside the detail.','texture'],
  ['Fabric laid open','scale','Show a larger uninterrupted section of the actual body laid open to convey repeat spacing and colour.','body'],
];
const suit:View[]=[
  ['Complete look','hero','Full-length front view of the photographed outfit on an adult model. Include only components evidenced in the references.'],
  ['Neckline and front','detail','Frame the actual neckline and front construction, with a perpendicular view of the finish.','front'],
  ['Side silhouette','lifestyle','Three-quarter standing pose. Show the cut, sleeve length and fall visible in the source.'],
  ['Set laid out','scale','Arrange the documented pieces separately on a neutral surface, with edges visible.','set'],
  ['Surface detail','detail','Show the exact featured motif, stitch or plain surface as photographed.','motif'],
  ['Seated styling','lifestyle','A seated editorial composition with the front and sleeves unobstructed.'],
  ['Hem and sleeve','detail','Frame the observed sleeve or hem finish against a neutral background.','border'],
  ['Component detail','detail','Show the photographed coordinating component separately. If only a top is shown, use a close view of its side.','dupatta'],
];
const unstitched:View[]=[
  ['All fabric cuts','hero','Arrange the supplied unstitched cuts in a single overhead composition with their edges visible.'],
  ['Front panel','detail','Show the documented front panel and its design placement.','panel'],
  ['Colour pairing','lifestyle','Arrange the cut fabrics loosely side by side in daylight.'],
  ['Edge finish','detail','Show the documented panel edge and repeat.','border'],
  ['Motif close-up','detail','Photograph the best-evidenced motif or plain surface.','motif'],
  ['Fabric fall','lifestyle','Hang the uncut lengths loosely to show their fall.'],
  ['Component detail','detail','Isolate one photographed coordinating fabric.','dupatta'],
  ['Panel layout','scale','Display the physical panel laid open from another angle, keeping its proportions.','set'],
];
export type Vote = {sceneNote:string|null;decision:string;look?:string};
export function chooseLook(direction:Direction,votes:Vote[]):Look {
  const score=(look:Look)=>votes.filter(v=>v.look===look).reduce((sum,v)=>sum+(v.decision==='APPROVED'?1:-1),0);
  return votes.filter(v=>v.look===direction.alternate).length>=3 && score(direction.alternate)>score(direction.look)+2 ? direction.alternate:direction.look;
}
export function buildGallery(spec:GallerySpec,strategy:StrategyKey,urls:string[],count:number,votes:Vote[]=[]):GalleryRecipe[] {
  const look=chooseLook(spec.direction,votes);
  const group=spec.family==='saree'?saree:spec.family==='suit'?suit:spec.family==='unstitched'?unstitched:null;
  const presets=STRATEGIES[strategy].scenes;
  const objectViews:View[]=[
    [presets[0].sceneNote,'hero',presets[0].composition],
    ['Surface detail','detail','Show the most useful documented detail or finish, with sharp focus and natural colour.','texture'],
    ['Styled in context','lifestyle',presets.find(s=>s.sceneType==='lifestyle')?.composition || 'Show the product in an appropriate uncluttered setting.'],
    ['Shape and scale','scale','Show the whole product from an angle supported by the source. Use a familiar neutral setting for scale; omit numerical measurements.'],
    ['Feature close-up','detail','Make the identified construction, hardware, motif or edge easy to inspect.','motif'],
    ['Alternate arrangement','lifestyle','Use a different three-quarter composition showing how the product sits or is worn, as appropriate to its category.'],
  ];
  const views=group || objectViews;
  const score=(label:string)=>votes.filter(v=>v.sceneNote===label).reduce((n,v)=>n+(v.decision==='APPROVED'?1:-1),0);
  // Keep essential coverage. Choose secondary compositions using actual editor decisions.
  const core=group?6:4;
  const ordered=[...views.slice(0,core),...views.slice(core).sort((a,b)=>score(b[0])-score(a[0]))].slice(0,count);
  const features=spec.features.filter(f=>urls.includes(f.url));
  const anchors=features.filter(f=>f.label==='Colour' || f.label==='Border or edge');
  const guided=urls.flatMap(url=>{
    const source=capturedShot(url);
    return source ? [{url,...source}] : [];
  });
  const fabricBase=spec.family==='saree' && spec.correction
    ? (guided.find(g=>g.guide==='saree' && g.shot.id==='drape') ?? guided.find(g=>g.guide==='saree' && g.shot.id==='body'))?.url : undefined;
  const preferred=spec.direction.detail.map(i=>urls[i-1]).filter(Boolean);
  return ordered.map(([label,sceneType,composition,focus],index)=>{
    const isRunningBorder=(url:string)=>anchors.some(f=>f.url===url && f.label==='Border or edge' && /^(?:continuous\s+)?(?:runs lengthwise|running border|lengthwise border)\b/i.test(f.note.trim()));
    const palluRefs=urls.filter(url=>url.toLowerCase().includes('-pallu.'));
    if (focus==='pallu' && palluRefs.length && !spec.correction && palluRefs.every(isRunningBorder)) {
      label='Running border along the drape';
      composition='Show the lengthwise border following the drape continuously. Keep the free end folded out of view.';
      focus='border';
    }
    const feature=features.find(f=>focus && (f.label+' '+f.note).toLowerCase().includes(focus)) ||
      (focus==='motif'||focus==='texture'?features[index%Math.max(1,features.length)]:undefined);
    const guide=focus && urls.find(u=>u.toLowerCase().includes('-'+focus+'.'));
    const proofBase=index===0 ? fabricBase : undefined;
    if (proofBase) {
      label='Fabric placement proof';
      composition='Edit the first photograph in its existing arrangement. Preserve the fabric outline, folds, orientation and visible edges exactly. Keep a laid-out piece laid out. Introduce no model or new drape. Use the other numbered photos to check the body and end-panel junction. Change only the surrounding presentation.';
    }
    const refs=[...new Set([proofBase,urls[0],...anchors.map(f=>f.url),feature?.url,guide,...guided.map(g=>g.url),...(focus?preferred:[]),...urls].filter((u):u is string=>!!u))].slice(0,8);
    const featureContext=feature && refs.includes(feature.url) ? 'Reference '+(refs.indexOf(feature.url)+1)+' is the merchant’s feature close-up ('+feature.label+'). Match its visible detail.' : '';
    const styling=sceneType==='detail'?'True-colour neutral daylight, clean tight composition.':looks[look];
    const consistency=spec.family==='unstitched'?'Show fabric lengths only. Keep every cut unstitched.':
      'Use consistent styling across the set. Keep the product unobscured and accessories understated. Never imply a styling prop is included.';
    return {label,sceneType,aspect:sceneType==='detail'?'1:1':'4:5',composition:[composition,styling,featureContext,referenceDirections(refs,features),consistency,
      'Image one establishes the product identity. A merchant-labelled colour reference takes precedence for shade and depth. Only depict features supported by the originals.'].join(' '),refs,look};
  });
}
