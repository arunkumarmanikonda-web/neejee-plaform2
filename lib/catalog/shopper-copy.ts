export const shopperCopyGuidance = [
  'Write for a shopper deciding whether this particular piece suits them. Describe the object directly. Lead with its identity and one feature that distinguishes it. Use the merchant-confirmed shade, including its depth or undertone, ahead of colour inferred under studio light.',
  'Use the card caption for one detail visible at a glance. Use the description for what the wearer or owner will notice next. For a saree, describe the body, border or pallu. For a suit, describe the cut and confirmed pieces. For an object, describe its shape, finish or confirmed dimensions. Keep styling suggestions separate from what is included.',
  'Photographs, supplier notes and the brief are private evidence. In customer copy, say “Fine stripes edge the pallu”. Avoid phrases such as “shown close up in the original photographs”, “the supplier notes say” or “as seen in the images”. Omit an uncertain detail. Never turn a photographed accessory into an included item.',
  'For search, write a distinct, readable title with the product type, confirmed material, craft or origin and a distinguishing feature where relevant. Write a short meta description that identifies the piece and adds a useful detail. Use terms a customer would search for naturally. Avoid keyword lists in prose, repeated synonyms, unsupported claims and generic superlatives.',
].join('\n');

// Remove references to the intake process from generated prose. An intentional
// shopper-facing colour discrepancy notice and products such as photo frames remain valid.
const evidenceImage = '(?:(?:the|these|our)\\s+)?(?:(?:original|raw|uploaded|supplied|source|reference|product|close[- ]up)\\s+)*(?:photos?|photographs?|images?)\\b';
const trailingSource = new RegExp('(?:,?\\s+(?:as\\s+)?(?:shown|seen|visible|pictured|photographed)(?:\\s+(?:up close|close[- ]up|clearly))?\\s+in\\s+' + evidenceImage + ')(?=[.!?,;:]?$)', 'i');
const sourceLead = new RegExp('^(?:' + evidenceImage + '\\s+(?:clearly\\s+)?(?:show(?:s)?|reveal(?:s)?)\\s+(?:that\\s+)?|(?:as\\s+)?(?:seen|shown)\\s+in\\s+' + evidenceImage + ',\\s*)', 'i');
const residualSource = /\b(?:(?:original|raw|uploaded|supplied|source|reference)\s+(?:photos?|photographs?|images?)|(?:supplier|merchant|product)\s+(?:notes|brief)\s+(?:say|state|mention|describe|indicate)|according to (?:the )?(?:brief|notes))\b/i;

export function shopperCopy(value: string): string {
  return value.split(/(?<=[.!?])\s+/u).flatMap(sentence => {
    const trimmed = sentence.trim();
    const withoutSource = trimmed.replace(trailingSource, '').replace(sourceLead, '').trim();
    if (!withoutSource || residualSource.test(withoutSource)) return [];
    if (withoutSource === trimmed) return [trimmed];
    return [withoutSource.charAt(0).toUpperCase() + withoutSource.slice(1)];
  }).join(' ');
}
