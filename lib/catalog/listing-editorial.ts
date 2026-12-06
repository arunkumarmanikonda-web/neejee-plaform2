import { copyFields } from './raw-copy-fields';
import { findSareeTerms, normalizeSareeText } from '../saree-vocabulary';
import { readPieceFacts, type PieceFacts } from './piece-notes';

type Input=Record<string,unknown>;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const sentence=(v:string)=>v ? v.replace(/[.!?]+$/,'')+'.' : '';
// These are town-to-state lookups. A product's design name alone is never its place of manufacture.
const places=[
  ['Chanderi','Madhya Pradesh'],['Maheshwar','Madhya Pradesh'],['Varanasi','Uttar Pradesh'],['Banaras','Uttar Pradesh'],
  ['Lucknow','Uttar Pradesh'],['Kanchipuram','Tamil Nadu'],['Madurai','Tamil Nadu'],['Jaipur','Rajasthan'],
  ['Bagru','Rajasthan'],['Sanganer','Rajasthan'],['Kota','Rajasthan'],['Kaithoon','Rajasthan'],['Bhuj','Gujarat'],
  ['Patan','Gujarat'],['Bhagalpur','Bihar'],['Paithan','Maharashtra'],['Yeola','Maharashtra'],
  ['Pochampally','Telangana'],['Dharmavaram','Andhra Pradesh'],['Srikalahasti','Andhra Pradesh'],['Machilipatnam','Andhra Pradesh'],
  ['Mysuru','Karnataka'],['Bishnupur','West Bengal'],
] as const;

export function listingOrigin(input:Input) {
  const given=text(input.region), notes=text(input.notes);
  const explicit=places.filter(([town])=>new RegExp('(?:^|[.!?;]\\s*|\\b(?:saree|sari|suit|piece)\\s+)(?:(?:made|woven|crafted|produced)\\s+in|from|origin\\s*:)\\s+'+town+'\\b','i').test(notes));
  const ambiguous=/\b(?:not from|not (?:made|woven) in|inspired by|in the style of)\b/i.test(notes);
  const matches=given ? places.filter(([name])=>normalizeSareeText(given).split(' ').includes(name.toLowerCase())) : ambiguous ? [] : explicit;
  const place=matches.length===1?matches[0]:undefined;
  const region=given || place?.[0] || '';
  const state=text(input.state) || place?.[1] || '';
  const category=[text(input.categoryName),text(input.categoryPath),text(input.name)].join(' ');
  const traditions=findSareeTerms(category).filter(t=>t.kind==='tradition' || t.kind==='technique');
  const craft=text(input.craft) || (/inspired|style|imitation|lookalike/i.test(category+' '+notes) ? '' :
    traditions.length===1 && (normalizeSareeText(region)===normalizeSareeText(traditions[0].name) || text(input.categoryName).toLowerCase()===traditions[0].name.toLowerCase()) ? traditions[0].name : '');
  return {region,state,craft,cluster:text(input.cluster)};
}

export function listingEditorial(input:Input) {
  const facts=readPieceFacts(input.pieceFacts);
  const origin=listingOrigin(input);
  const identity=[text(input.name),text(input.categoryName),text(input.categoryPath)].join(' ').toLowerCase();
  const textile=/saree|sari\b|suit|kurta|apparel|dupatta|textile|dress|garment/.test(identity);
  const noun=/saree|sari\b/.test(identity)?'saree':/suit|kurta/.test(identity)?'set':textile?'garment':'piece';
  const features: [keyof PieceFacts,string][]=[['border','Border'],['pallu','Pallu'],['motif','Pattern'],['finish','Finish'],['drape','Drape'],['contents','Included']];
  const details=features.filter(([key])=>facts[key]).map(([key,label])=>sentence(label+' detail — '+facts[key]));
  const location=[origin.region,origin.state].filter(Boolean).join(', ');
  const supplied=text(input.description);
  const headline=text(input.poeticLine);
  const story=[supplied || headline || (facts.colour?sentence('The '+noun+' features '+facts.colour):''),location && !supplied.toLowerCase().includes(location.toLowerCase()) ? sentence('This '+noun+' comes from '+location) : ''].filter(Boolean).join(' ');
  const craftNote=details.slice(0,2).join(' ') || (text(input.technique)?sentence('Technique — '+text(input.technique)):'') || (facts.designReference?sentence('The design draws on '+facts.designReference):'') || headline || (text(input.material)?sentence('Material — '+text(input.material)):'');
  const careInstructions=text(input.careInstructions) || (textile?'Follow the sewn-in or supplied care label for cleaning. Store the '+noun+' clean and dry, away from direct sunlight.':'Follow the supplied care instructions. Handle the piece by its strongest parts and keep it protected during storage.');
  const sustainabilityNote=text(input.sustainabilityNote) || (textile?'To extend the life of the '+noun+', give it space in storage and attend to loose threads or small snags before the next wear.':'Keep the piece in use for longer by protecting the finish during storage and transport.');
  return {...origin,story,craftNote,careInstructions,sustainabilityNote};
}

export function mergePieceFacts(...sources:unknown[]):PieceFacts {
  return Object.assign({},...sources.map(readPieceFacts));
}

export function editorSuggestions(product:Input, raw:unknown, saved:unknown) {
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) return {};
  const brief=raw as Input;
  const supplied=(brief.suggestedCopy && typeof brief.suggestedCopy==='object' ? brief.suggestedCopy : {}) as Input;
  const pieceFacts=mergePieceFacts(brief.suggestedPieceFacts,saved);
  const derived=listingEditorial({...product,notes:brief.notes,pieceFacts});
  const candidates:Input={...derived,...Object.fromEntries(Object.entries(supplied).filter(([,v])=>text(v)))};
  const changes:Record<string,string>={};
  for (const field of Object.keys(copyFields)) {
    const previous=text(product[field]);
    const placeholder=field==='story' && previous==='Place of making: '+text(product.region)+'.' ||
      field==='description' && previous==='Made in '+text(product.region)+'.';
    if ((!previous || placeholder) && text(candidates[field])) changes[field]=text(candidates[field]);
  }
  return {...changes,pieceFacts};
}
