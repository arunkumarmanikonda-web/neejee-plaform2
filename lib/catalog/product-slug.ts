export function productSlug(title:string) {
  const full=title.normalize('NFKC').toLowerCase().trim();
  const primary=full.split(/\s+(?:with|featuring)\s+/)[0];
  const name=/\b(saree|sari|suit|set|kurta|dupatta|shawl|lamp|vase|bowl|necklace|earrings?|table|chair)\b/.test(primary) ? primary : full;
  const words=name.replace(/['’]/g,'').match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  let slug='';
  for (const word of words) {
    if (slug && slug.length+word.length+1>58) break;
    slug=slug ? slug+'-'+word : word.slice(0,58);
  }
  return slug || 'product';
}
