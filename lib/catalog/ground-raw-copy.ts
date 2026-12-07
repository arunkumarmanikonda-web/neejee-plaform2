import { shopperCopy } from './shopper-copy';
import { copyFields } from './raw-copy-fields';
import type { PieceFacts } from './piece-notes';

// Process and composition cannot be established by looking at a photograph.
const claims = [
  /\bhand[\s-]?(?:woven|loom(?:ed)?|crafted|made|spun|dyed|embroidered)\b/gi,
  /\b(?:zari|artisan[s]?|organic|certified|sustainable|sustainability|recycled|biodegradable)\b/gi,
  /\b(?:natural fib(?:re|er)s?|minimal chemical processing|dry[\s-]?clean(?:ing)?|machine wash(?:able)?)\b/gi,
];
const quotedFields = new Set(['craft','material','region','state','cluster','technique','careInstructions','sustainabilityNote']);
const quotedFacts: (keyof PieceFacts)[] = ['cloth','weave','handfeel','fit','dimensions','contents','variation'];

const normal = (text:string) => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function recorded(notes:string, value:string) {
  const phrase = normal(value);
  return !!phrase && (' '+normal(notes)+' ').includes(' '+phrase+' ');
}

function supportedSentence(sentence:string, notes:string) {
  return claims.every(pattern => Array.from(sentence.matchAll(pattern)).every(([term]) => {
    if (!recorded(notes,term)) return false;
    return !['not ','no ','without ','faux ','imitation '].some(prefix => recorded(notes,prefix+term))
      && ![' style',' look',' effect'].some(suffix => recorded(notes,term+suffix));
  }));
}

function supportedText(value:string, notes:string) {
  return shopperCopy(value).split(/(?<=[.!?])\s+/u)
    .map(part => part.trim()).filter(part => supportedSentence(part,notes)).join(' ');
}

function fitText(value:string, limit:number) {
  if (value.length <= limit) return value;
  const complete = value.slice(0,limit).match(/^.*[.!?](?=\s|$)/u);
  if (complete) return complete[0];
  const head = value.slice(0,limit-1);
  const words = (head.match(/^(.*)\s+\S*$/u)?.[1] || '').replace(/[\s,.:;–—-]+$/u,'');
  return words ? words+'…' : '';
}

export function groundedRawCopy(result:Record<string,unknown>, notes:string, categoryName:string) {
  const copy:Record<string,string> = {};
  for (const [field,limit] of Object.entries(copyFields)) {
    const value = typeof result[field] === 'string' ? (result[field] as string).trim() : '';
    const grounded = quotedFields.has(field)
      ? (recorded(notes,value) && supportedSentence(value,notes) ? value : '')
      : supportedText(value,notes);
    copy[field] = fitText(grounded,limit);
  }
  copy.name ||= categoryName;
  copy.description ||= copy.name;
  copy.poeticLine ||= copy.description.length <= copyFields.poeticLine ? copy.description : copy.name;
  if (!copy.seoTitle || (copy.seoTitle.endsWith('…') && copy.name.length <= copyFields.seoTitle)) {
    copy.seoTitle = fitText(copy.name,copyFields.seoTitle);
  }
  copy.seoDesc ||= fitText(copy.description,copyFields.seoDesc);
  copy.catalogueStoryBlock ||= copy.poeticLine;
  copy.craftNote ||= [copy.material,copy.technique,copy.craft].filter(Boolean).join(' · ') || copy.poeticLine;
  copy.semHeadline ||= fitText(copy.shortName || copy.name,copyFields.semHeadline);
  copy.semDescription ||= fitText(copy.poeticLine,copyFields.semDescription);
  copy.semKeywords ||= [...new Set([copy.name,copy.shortName,categoryName,[copy.material,categoryName].filter(Boolean).join(' ')].filter(Boolean))].join(', ');
  return copy;
}

export function groundedRawFacts(facts:PieceFacts, notes:string) {
  for (const key of Object.keys(facts) as (keyof PieceFacts)[]) {
    const value = shopperCopy(facts[key]!);
    // This field records measurements. A material name copied from the brief is not a length.
    const missingMeasurement = key === 'cloth' && !/(?:[0-9०-९¼½¾]|\b(?:metres?|meters?|yards?|inches|feet|centimetres?|centimeters?)\b)/iu.test(value);
    if (!value || missingMeasurement || !supportedSentence(value,notes) || (quotedFacts.includes(key) && !recorded(notes,value))) delete facts[key];
    else facts[key] = value;
  }
  return facts;
}
